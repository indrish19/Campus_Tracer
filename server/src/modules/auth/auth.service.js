import crypto from "crypto";
import axios from "axios";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Student } from "../../models/Student.js";
import { Staff } from "../../models/Staff.js";
import { GithubAccount } from "../../models/GithubAccount.js";
import { AuditLog } from "../../models/AuditLog.js";
import { Setting } from "../../models/Setting.js";
import { ApiError } from "../../utils/ApiError.js";
import { env } from "../../config/env.js";
import { encryptToken, decryptToken } from "../../utils/encryptToken.js";
import { dispatchInitialSync } from "../../queues/github.queue.js";
import { logger } from "../../utils/logger.js";

const DUMMY_BCRYPT_HASH = bcrypt.hashSync("TimingEqualizerDummy#2026!", 12);

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getOAuthStateSecret() {
  return env.SESSION_SECRET || env.JWT_SECRET;
}

function signOAuthState(mode = "login") {
  const payload = {
    n: crypto.randomBytes(16).toString("hex"),
    m: mode === "register" ? "register" : "login",
    ts: Date.now(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getOAuthStateSecret())
    .update(encoded)
    .digest("hex");
  return `${encoded}.${sig}`;
}

function verifyOAuthState(stateToken) {
  if (!stateToken || typeof stateToken !== "string" || !stateToken.includes(".")) {
    return null;
  }
  const [encoded, sig] = stateToken.split(".");
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac("sha256", getOAuthStateSecret())
    .update(encoded)
    .digest("hex");
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed?.ts || Date.now() - parsed.ts > 15 * 60 * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function makeAuthError(statusCode, message, { code, fieldErrors } = {}) {
  const err = new ApiError(statusCode, message);
  if (code) err.code = code;
  if (fieldErrors) err.fieldErrors = fieldErrors;
  return err;
}

function formatZodFieldErrors(zodError) {
  const errors = {};
  for (const issue of zodError.issues || zodError.errors || []) {
    const field = String(issue.path?.[0] || "_form");
    if (!errors[field]) errors[field] = [];
    if (!errors[field].includes(issue.message)) {
      errors[field].push(issue.message);
    }
  }
  return errors;
}

export class AuthService {
  /**
   * Generates the GitHub OAuth authorization URL with HMAC-signed CSRF state and PKCE challenge
   */
  getGithubAuthorizeUrl(options = {}) {
    const mode = options.mode === "register" ? "register" : "login";
    const state = signOAuthState(mode);
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");

    const baseUrl = "https://github.com/login/oauth/authorize";
    const originBase = (options.callbackOrigin || env.CLIENT_URL).replace(/\/+$/, "");
    const redirectUri = process.env.GITHUB_CALLBACK_URL || `${originBase}/api/auth/github/callback`;
    const params = new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      scope: "read:user user:email",
      redirect_uri: redirectUri,
    });

    return {
      url: `${baseUrl}?${params.toString()}`,
      state,
      codeVerifier,
      mode,
    };
  }

  /**
   * Handles GitHub OAuth callback for both self-registration verification and login.
   * Uses HMAC-signed state + double-submit cookie verification (CSRF protection).
   */
  async handleGithubCallback(code, state, cookieState, cookieVerifier, reqMeta = {}) {
    const parsedState = verifyOAuthState(state);
    if (!state || !cookieState || state !== cookieState || !parsedState) {
      throw new ApiError(
        400,
        "Invalid or expired OAuth state parameter (CSRF protection failed)."
      );
    }

    if (!code) {
      throw new ApiError(400, "Missing authorization code from GitHub.");
    }

    // 1. Exchange code for access & refresh tokens
    let tokenData;
    try {
      const response = await axios.post(
        "https://github.com/login/oauth/access_token",
        {
          client_id: env.GITHUB_CLIENT_ID,
          client_secret: env.GITHUB_CLIENT_SECRET,
          code,
          ...(cookieVerifier ? { code_verifier: cookieVerifier } : {}),
        },
        {
          headers: { Accept: "application/json" },
        }
      );
      tokenData = response.data;
    } catch (err) {
      throw new ApiError(502, `GitHub token exchange failed: ${err.message}`);
    }

    if (tokenData.error) {
      throw new ApiError(
        400,
        `GitHub OAuth error: ${tokenData.error_description || tokenData.error}`
      );
    }

    const {
      access_token,
      expires_in,
      refresh_token,
    } = tokenData;

    if (!access_token) {
      throw new ApiError(502, "No access token returned by GitHub.");
    }

    // 2. Fetch authenticated GitHub user profile (real numeric GitHub ID + stats)
    let githubUser;
    try {
      const userRes = await axios.get("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${access_token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "GitHub-Insight-Campus/1.0.0",
        },
      });
      githubUser = userRes.data;
    } catch (err) {
      throw new ApiError(502, `Failed to retrieve GitHub user profile: ${err.message}`);
    }

    const githubIdStr = String(githubUser.id);
    const loginLower = githubUser.login.toLowerCase();

    // 3. Look up existing Student strictly by githubId (or unlinked legacy githubUsername)
    const student = await Student.findOne({
      $and: [
        {
          $or: [
            { githubId: githubIdStr },
            {
              githubId: null,
              githubUsername: new RegExp(`^${escapeRegex(loginLower)}$`, "i"),
            },
          ],
        },
        { deletedAt: null },
      ],
    });

    const buildRegSessionToken = () => {
      let encryptedAccessToken = "";
      let encryptedRefreshToken = null;
      try {
        encryptedAccessToken = encryptToken(access_token);
        encryptedRefreshToken = refresh_token ? encryptToken(refresh_token) : null;
      } catch (encErr) {
        logger.warn(`Registration OAuth token encryption notice: ${encErr.message}`);
      }
      return jwt.sign(
        {
          purpose: "github_self_register",
          githubId: githubIdStr,
          githubUsername: loginLower,
          displayName: githubUser.name || githubUser.login,
          avatarUrl: githubUser.avatar_url || "",
          profileUrl: githubUser.html_url || `https://github.com/${githubUser.login}`,
          email: githubUser.email ? githubUser.email.toLowerCase() : "",
          publicRepos: githubUser.public_repos || 0,
          followers: githubUser.followers || 0,
          bio: githubUser.bio || "",
          encryptedAccessToken,
          encryptedRefreshToken,
          tokenExpiresAt: expires_in ? new Date(Date.now() + expires_in * 1000).toISOString() : null,
          verifiedAt: new Date().toISOString(),
        },
        env.JWT_SECRET,
        { expiresIn: "30m" }
      );
    };

    // 4A. Self-registration verification flow (/register Step 2)
    if (parsedState.m === "register") {
      if (student) {
        return {
          redirectUrl: "/register?step=2&oauthError=github_already_linked",
        };
      }
      const githubRegToken = buildRegSessionToken();
      return {
        mode: "register",
        githubRegToken,
        redirectUrl: "/register?step=2&github=verified",
      };
    }

    // 4B. Login flow ("Continue with GitHub"): if unlinked, send to /register Step 2 prefilled
    if (!student) {
      await AuditLog.create({
        actorId: null,
        action: "GITHUB_OAUTH_UNLINKED_REDIRECT_REGISTER",
        targetType: "Student",
        details: {
          githubUsername: githubUser.login,
          githubId: githubIdStr,
        },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });

      const githubRegToken = buildRegSessionToken();
      return {
        mode: "register_prefill",
        githubRegToken,
        redirectUrl: "/register?step=2&github=prefilled",
      };
    }

    // 5. Suspended / Inactive: Block access
    if (student.status === "suspended" || student.status === "inactive" || student.isActive === false) {
      await AuditLog.create({
        actorId: student._id,
        actorRole: "student",
        action: "STUDENT_CLAIM_BLOCKED_SUSPENDED",
        targetType: "Student",
        targetId: student._id.toString(),
        details: {
          rollNumber: student.rollNumber,
          githubUsername: student.githubUsername,
          status: student.status,
        },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });

      return {
        redirectError: "suspended",
      };
    }

    if (student.status === "pending") {
      return {
        redirectUrl: "/pending-approval",
      };
    }

    // 6. FOUND AND ACTIVE: Update verification and token status
    const isFirstClaim = !student.githubVerified || !student.ownershipVerifiedAt;
    const now = new Date();
    student.githubId = githubIdStr;
    student.githubUsername = loginLower;
    student.githubVerified = true;
    student.githubVerifiedAt = student.githubVerifiedAt || now;
    student.ownershipVerifiedAt = student.ownershipVerifiedAt || now;
    student.githubFollowers = githubUser.followers ?? student.githubFollowers ?? 0;
    student.publicRepoCount = githubUser.public_repos ?? student.publicRepoCount ?? 0;
    student.lastLoginAt = now;
    if (githubUser.avatar_url) {
      student.avatarUrl = githubUser.avatar_url;
      student.avatar = githubUser.avatar_url;
    }
    if (!student.bio && githubUser.bio) {
      student.bio = githubUser.bio;
    }

    // Store encrypted tokens (AES-256-GCM) in GithubAccount
    if (access_token) {
      try {
        const encryptedAccessToken = encryptToken(access_token);
        const encryptedRefreshToken = refresh_token ? encryptToken(refresh_token) : null;
        const tokenExpiresAt = expires_in ? new Date(Date.now() + expires_in * 1000) : null;

        let githubAccount = await GithubAccount.findOne({ githubId: githubIdStr });
        const accountFields = {
          studentId: student._id,
          githubId: githubIdStr,
          username: loginLower,
          displayName: githubUser.name || githubUser.login,
          avatarUrl: githubUser.avatar_url || "",
          profileUrl: githubUser.html_url || "",
          email: githubUser.email || student.universityEmail || student.email || "",
          accessToken: encryptedAccessToken,
          ...(encryptedRefreshToken ? { refreshToken: encryptedRefreshToken } : {}),
          tokenExpiresAt,
          scope: ["read:user", "user:email"],
          totalPublicRepos: githubUser.public_repos || 0,
          bio: githubUser.bio || "",
          isActive: true,
        };

        if (githubAccount) {
          Object.assign(githubAccount, accountFields);
          await githubAccount.save();
        } else {
          githubAccount = await GithubAccount.create(accountFields);
        }
        student.githubAccountId = githubAccount._id;
      } catch (encErr) {
        logger.warn(`User token encryption notice: ${encErr.message}`);
      }
    }

    await student.save();

    // 7. Issue short-lived 15m JWT + 7d refresh token
    const token = student.generateAuthToken("15m");
    const refreshToken = jwt.sign(
      { id: student._id, type: "student", role: "student", tokenVersion: student.tokenVersion || 0 },
      env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    // 8. Write AuditLog
    await AuditLog.create({
      actorId: student._id,
      actorRole: "student",
      action: "STUDENT_CLAIM_SUCCESS",
      targetType: "Student",
      targetId: student._id.toString(),
      details: {
        rollNumber: student.rollNumber,
        githubUsername: student.githubUsername,
        githubId: student.githubId,
        isFirstClaim,
      },
      ipAddress: reqMeta.ip || "",
      userAgent: reqMeta.userAgent || "",
    });

    return {
      student,
      token,
      refreshToken,
      redirectUrl: "/student/home",
    };
  }

  /**
   * Automatically verifies and refreshes GitHub access token before API operations
   */
  async getValidGitHubToken(githubAccount) {
    if (!githubAccount) {
      throw new ApiError(404, "GitHub account not found.");
    }

    // Check if token is still valid (with 5-minute safety buffer)
    const isStillValid =
      !githubAccount.tokenExpiresAt ||
      new Date(githubAccount.tokenExpiresAt).getTime() > Date.now() + 5 * 60 * 1000;

    if (isStillValid && githubAccount.accessToken) {
      return decryptToken(githubAccount.accessToken);
    }

    // If expired and we have a refresh token, request refreshed credentials
    if (githubAccount.refreshToken) {
      try {
        const decryptedRefresh = decryptToken(githubAccount.refreshToken);
        const response = await axios.post(
          "https://github.com/login/oauth/access_token",
          {
            client_id: env.GITHUB_CLIENT_ID,
            client_secret: env.GITHUB_CLIENT_SECRET,
            grant_type: "refresh_token",
            refresh_token: decryptedRefresh,
          },
          {
            headers: { Accept: "application/json" },
          }
        );

        const data = response.data;
        if (data.access_token) {
          githubAccount.accessToken = encryptToken(data.access_token);
          if (data.refresh_token) {
            githubAccount.refreshToken = encryptToken(data.refresh_token);
          }
          if (data.expires_in) {
            githubAccount.tokenExpiresAt = new Date(Date.now() + data.expires_in * 1000);
          }
          await githubAccount.save();
          return data.access_token;
        }
      } catch (err) {
        logger.error(`GitHub token auto-refresh failed: ${err.message}`);
      }
    }

    // Mark sync status failed if refresh cannot complete
    githubAccount.syncStatus = "failed";
    await githubAccount.save();
    throw new ApiError(401, "GitHub session expired. Please sign in with GitHub again.");
  }

  /**
   * Disconnects a student's GitHub integration and deletes sensitive tokens
   */
  async disconnectGithub(studentId) {
    const student = await Student.findById(studentId);
    if (!student) {
      throw new ApiError(404, "Student not found.");
    }

    const githubAccount = await GithubAccount.findOne({
      studentId,
      isActive: true,
    });

    if (!githubAccount) {
      throw new ApiError(404, "No linked GitHub account found to disconnect.");
    }

    // Attempt token revocation with GitHub application endpoint if configured
    try {
      if (githubAccount.accessToken) {
        const plainToken = decryptToken(githubAccount.accessToken);
        await axios.delete(
          `https://api.github.com/applications/${env.GITHUB_CLIENT_ID}/grant`,
          {
            headers: {
              Accept: "application/vnd.github+json",
              "User-Agent": "GitHub-Insight-Campus/1.0.0",
            },
            auth: {
              username: env.GITHUB_CLIENT_ID,
              password: env.GITHUB_CLIENT_SECRET,
            },
            data: { access_token: plainToken },
          }
        ).catch(() => {});
      }
    } catch {
      // Best-effort remote revocation
    }

    // Remove tokens and deactivate link
    githubAccount.accessToken = "revoked";
    githubAccount.refreshToken = null;
    githubAccount.isActive = false;
    githubAccount.syncStatus = "failed";
    await githubAccount.save();

    student.githubAccountId = null;
    student.githubUsername = null;
    await student.save();

    // Audit log
    await AuditLog.create({
      actorId: student._id,
      actorRole: student.role,
      action: "DISCONNECT_GITHUB",
      targetType: "Student",
      targetId: student._id.toString(),
      details: { githubId: githubAccount.githubId, username: githubAccount.username },
    });

    return {
      message: "GitHub account disconnected and credentials purged successfully.",
    };
  }

  /**
   * Admin / Faculty login with Zod validation, bcrypt comparison,
   * account lockout (15 min after 5 failures), rate limit logging, and AuditLog recording.
   */
  async loginStaff(credentials, reqMeta = {}) {
    const StaffLoginSchema = z.object({
      username: z
        .string({ required_error: "Username is required" })
        .min(1, "Username is required")
        .trim(),
      password: z
        .string({ required_error: "Password is required" })
        .min(1, "Password is required"),
    });

    const parsed = StaffLoginSchema.parse(credentials);
    const cleanUsername = parsed.username.toLowerCase();

    // Find staff user by case-insensitive username or email
    const staff = await Staff.findOne({
      $or: [{ username: cleanUsername }, { email: cleanUsername }],
    }).select("+password");

    // Generic error for unknown user
    if (!staff) {
      try {
        await AuditLog.create({
          actorId: null,
          actorRole: "anonymous",
          action: "STAFF_LOGIN_FAILURE",
          targetType: "Staff",
          targetId: cleanUsername,
          details: { reason: "User not found", username: cleanUsername },
          ipAddress: reqMeta.ip || "",
          userAgent: reqMeta.userAgent || "",
        });
      } catch (_) {}
      throw new ApiError(401, "Invalid credentials");
    }

    // Check account lockout
    if (staff.isLocked()) {
      try {
        await AuditLog.create({
          actorId: staff._id,
          actorRole: staff.role,
          action: "STAFF_ACCOUNT_LOCKOUT",
          targetType: "Staff",
          targetId: staff._id.toString(),
          details: {
            reason: "Attempted login on locked account",
            lockUntil: staff.lockUntil,
          },
          ipAddress: reqMeta.ip || "",
          userAgent: reqMeta.userAgent || "",
        });
      } catch (_) {}
      throw new ApiError(
        423,
        "Account is temporarily locked due to too many failed attempts. Please try again after 15 minutes."
      );
    }

    // Check if account is active
    if (!staff.isActive) {
      throw new ApiError(
        403,
        "Account has been deactivated. Please contact an administrator."
      );
    }

    // Compare candidate password
    const isMatch = await staff.comparePassword(parsed.password);

    if (!isMatch) {
      staff.failedLoginAttempts = (staff.failedLoginAttempts || 0) + 1;
      const isNowLocked = staff.failedLoginAttempts >= 5;

      if (isNowLocked) {
        staff.lockUntil = new Date(Date.now() + 15 * 60 * 1000); // 15-minute lockout
      }

      await staff.save();

      try {
        await AuditLog.create({
          actorId: staff._id,
          actorRole: staff.role,
          action: isNowLocked ? "STAFF_ACCOUNT_LOCKOUT" : "STAFF_LOGIN_FAILURE",
          targetType: "Staff",
          targetId: staff._id.toString(),
          details: {
            failedLoginAttempts: staff.failedLoginAttempts,
            locked: isNowLocked,
            lockUntil: staff.lockUntil,
          },
          ipAddress: reqMeta.ip || "",
          userAgent: reqMeta.userAgent || "",
        });
      } catch (_) {}

      if (isNowLocked) {
        throw new ApiError(
          423,
          "Account is locked for 15 minutes due to 5 consecutive failed attempts."
        );
      }

      throw new ApiError(401, "Invalid credentials");
    }

    // Login successful: reset lockout counters and record login timestamp
    staff.failedLoginAttempts = 0;
    staff.lockUntil = null;
    staff.lastLoginAt = new Date();
    await staff.save();

    try {
      await AuditLog.create({
        actorId: staff._id,
        actorRole: staff.role,
        action: "STAFF_LOGIN_SUCCESS",
        targetType: "Staff",
        targetId: staff._id.toString(),
        details: { username: staff.username, role: staff.role },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    // Issue JWT (15 min) + Refresh Session (7 days)
    const token = staff.generateAuthToken("15m");
    const refreshToken = jwt.sign(
      {
        id: staff._id,
        role: staff.role,
        username: staff.username,
        type: "staff",
        tokenVersion: staff.tokenVersion || 0,
      },
      env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    return {
      user: {
        id: staff._id.toString(),
        _id: staff._id,
        name: staff.name,
        username: staff.username,
        email: staff.email,
        role: staff.role,
        department: staff.department,
        mustChangePassword: Boolean(staff.mustChangePassword),
        isActive: staff.isActive,
        year: 0,
        section: staff.department || "General",
        activityDays: 0,
        projects: 0,
        skills: [],
      },
      token,
      refreshToken,
    };
  }

  /**
   * Change password for Staff (12+ chars) or Student (8+ chars, upper/lower/number)
   */
  async changePassword(userId, { currentPassword, newPassword }, reqMeta = {}, userType = null) {
    let staff = userType !== "student" ? await Staff.findById(userId).select("+password") : null;
    if (staff) {
      const StaffPasswordSchema = z.object({
        currentPassword: z.string().min(1, "Current password is required"),
        newPassword: z.string().min(12, "New password must be at least 12 characters long"),
      });
      const parsed = StaffPasswordSchema.parse({ currentPassword, newPassword });
      const isMatch = await staff.comparePassword(parsed.currentPassword);
      if (!isMatch) {
        throw new ApiError(400, "Current password does not match.");
      }

      staff.password = await bcrypt.hash(parsed.newPassword, 12);
      staff.mustChangePassword = false;
      staff.tokenVersion = (staff.tokenVersion || 0) + 1;
      await staff.save();

      try {
        await AuditLog.create({
          actorId: staff._id,
          actorRole: staff.role,
          action: "STAFF_PASSWORD_CHANGED",
          targetType: "Staff",
          targetId: staff._id.toString(),
          details: { username: staff.username },
          ipAddress: reqMeta.ip || "",
          userAgent: reqMeta.userAgent || "",
        });
      } catch (_) {}

      return { message: "Password updated successfully." };
    }

    const student = await Student.findById(userId).select("+passwordHash");
    if (!student || student.deletedAt) {
      throw new ApiError(404, "User account not found.");
    }

    const StudentPasswordSchema = z.object({
      currentPassword: z.string().min(1, "Current password is required"),
      newPassword: z
        .string()
        .min(8, "New password must be at least 8 characters long")
        .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
        .regex(/[a-z]/, "Password must contain at least one lowercase letter")
        .regex(/[0-9]/, "Password must contain at least one number"),
    });
    const parsed = StudentPasswordSchema.parse({ currentPassword, newPassword });
    const isMatch = await student.comparePassword(parsed.currentPassword);
    if (!isMatch) {
      throw new ApiError(400, "Current password does not match.");
    }

    student.passwordHash = await bcrypt.hash(parsed.newPassword, 12);
    student.tokenVersion = (student.tokenVersion || 0) + 1;
    await student.save();

    try {
      await AuditLog.create({
        actorId: student._id,
        actorRole: "student",
        action: "STUDENT_PASSWORD_CHANGED",
        targetType: "Student",
        targetId: student._id.toString(),
        details: { rollNo: student.rollNumber || student.rollNo },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return { message: "Password updated successfully." };
  }

  /**
   * Reads live public registration config (allowed email domains, approval mode, departments)
   */
  async getPublicAuthConfig() {
    const [domainsSetting, approvalSetting] = await Promise.all([
      Setting.findOne({ key: "allowed_email_domains" }).lean(),
      Setting.findOne({ key: "require_approval" }).lean(),
    ]);

    const allowedEmailDomains =
      Array.isArray(domainsSetting?.value?.domains) && domainsSetting.value.domains.length > 0
        ? domainsSetting.value.domains.map((d) => String(d).trim().toLowerCase()).filter(Boolean)
        : env.ALLOWED_EMAIL_DOMAINS;

    const requireApproval =
      typeof approvalSetting?.value === "boolean"
        ? approvalSetting.value
        : Boolean(approvalSetting?.value?.enabled);

    return {
      allowedEmailDomains,
      requireApproval,
      departments: ["CSE", "ECE", "EEE", "MECH", "CIVIL", "IT", "AIDS", "CSBS"],
      batches: ["2024-2028", "2023-2027", "2022-2026", "2025-2029"],
      rollNumberExample: "24341A05C3",
    };
  }

  /**
   * Decodes signed github_reg_session cookie for /register Step 2 card display
   */
  async getGithubRegisterStatus(githubRegToken) {
    if (!githubRegToken) {
      return { verified: false, github: null };
    }
    try {
      const decoded = jwt.verify(githubRegToken, env.JWT_SECRET);
      if (decoded.purpose !== "github_self_register" || !decoded.githubId) {
        return { verified: false, github: null };
      }

      const existing = await Student.findOne({
        githubId: String(decoded.githubId),
        deletedAt: null,
      })
        .select("_id")
        .lean();

      if (existing) {
        return {
          verified: false,
          alreadyLinked: true,
          github: null,
        };
      }

      return {
        verified: true,
        alreadyLinked: false,
        github: {
          githubId: String(decoded.githubId),
          username: decoded.githubUsername,
          displayName: decoded.displayName,
          avatarUrl: decoded.avatarUrl,
          profileUrl: decoded.profileUrl,
          publicRepos: decoded.publicRepos || 0,
          followers: decoded.followers || 0,
          verifiedAt: decoded.verifiedAt,
        },
      };
    } catch {
      return { verified: false, github: null };
    }
  }

  /**
   * Self-registration endpoint (POST /api/auth/register).
   * Requires OAuth-verified github_reg_session cookie (never trusts typed username).
   */
  async registerSelfServiceStudent(payload, githubRegToken, reqMeta = {}) {
    if (!githubRegToken) {
      throw makeAuthError(
        400,
        "Please connect and verify your GitHub account via OAuth before creating an account.",
        { code: "GITHUB_NOT_VERIFIED" }
      );
    }

    let ghSession;
    try {
      ghSession = jwt.verify(githubRegToken, env.JWT_SECRET);
      if (ghSession.purpose !== "github_self_register" || !ghSession.githubId) {
        throw new Error("Invalid session purpose");
      }
    } catch {
      throw makeAuthError(
        400,
        "Your GitHub verification session expired. Please click Connect GitHub again.",
        { code: "GITHUB_SESSION_EXPIRED" }
      );
    }

    const { allowedEmailDomains, requireApproval } = await this.getPublicAuthConfig();
    const rollRegex = new RegExp(env.ROLL_NUMBER_REGEX, "i");

    const RegisterSchema = z
      .object({
        fullName: z
          .string({ required_error: "Full name is required" })
          .trim()
          .min(2, "Full name must be at least 2 characters")
          .max(100, "Full name cannot exceed 100 characters"),
        rollNo: z
          .string({ required_error: "Roll number is required" })
          .trim()
          .min(4, "Roll number is required")
          .regex(rollRegex, "Invalid roll number format (e.g. 24341A05C3 or 24CS001)"),
        email: z
          .string({ required_error: "College email is required" })
          .trim()
          .toLowerCase()
          .email("Please provide a valid college email address")
          .refine(
            (val) => {
              const domain = val.split("@")[1] || "";
              return allowedEmailDomains.includes(domain.toLowerCase());
            },
            {
              message: `Email must end with an allowed college domain (${allowedEmailDomains.map((d) => `@${d}`).join(", ")})`,
            }
          ),
        department: z.enum(["CSE", "ECE", "EEE", "MECH", "CIVIL", "IT", "AIDS", "CSBS"], {
          errorMap: () => ({ message: "Please select a valid department" }),
        }),
        batch: z
          .string({ required_error: "Batch/year is required" })
          .trim()
          .regex(/^\d{4}-\d{4}$/, "Batch must be in YYYY-YYYY format (e.g. 2024-2028)"),
        password: z
          .string({ required_error: "Password is required" })
          .min(8, "Password must be at least 8 characters long")
          .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
          .regex(/[a-z]/, "Password must contain at least one lowercase letter")
          .regex(/[0-9]/, "Password must contain at least one number"),
        confirmPassword: z
          .string({ required_error: "Please confirm your password" })
          .min(1, "Please confirm your password"),
        consentAccepted: z.literal(true, {
          errorMap: () => ({
            message: "You must accept department public GitHub tracking consent to register.",
          }),
        }),
      })
      .refine((data) => data.password === data.confirmPassword, {
        path: ["confirmPassword"],
        message: "Passwords do not match",
      });

    const validation = RegisterSchema.safeParse({
      fullName: payload?.fullName ?? payload?.name ?? "",
      rollNo: (payload?.rollNo ?? payload?.rollNumber ?? "").toUpperCase(),
      email: payload?.email ?? payload?.universityEmail ?? "",
      department: (payload?.department || "CSE").toUpperCase(),
      batch: payload?.batch || "2024-2028",
      password: payload?.password ?? "",
      confirmPassword: payload?.confirmPassword ?? "",
      consentAccepted: Boolean(payload?.consentAccepted ?? payload?.consentGiven),
    });

    if (!validation.success) {
      throw makeAuthError(422, "Please fix the validation errors below.", {
        fieldErrors: formatZodFieldErrors(validation.error),
      });
    }

    const rollNumber = validation.data.rollNo.toUpperCase();
    const email = validation.data.email.toLowerCase();
    const githubIdStr = String(ghSession.githubId);
    const githubUsername = String(ghSession.githubUsername).toLowerCase();

    // Enforce unique rollNo, email, and githubId / githubUsername
    const existingConflict = await Student.findOne({
      $and: [
        {
          $or: [
            { rollNumber },
            { rollNo: rollNumber },
            { universityEmail: email },
            { email },
            { githubId: githubIdStr },
            { githubUsername },
          ],
        },
        { deletedAt: null },
      ],
    }).lean();

    if (existingConflict) {
      const existingRoll = (existingConflict.rollNumber || existingConflict.rollNo || "").toUpperCase();
      const existingEmail = (existingConflict.universityEmail || existingConflict.email || "").toLowerCase();
      if (existingConflict.githubId === githubIdStr || existingConflict.githubUsername === githubUsername) {
        throw makeAuthError(
          409,
          "This GitHub account is already linked to another registered student.",
          { code: "GITHUB_ALREADY_LINKED", fieldErrors: { github: ["GitHub account already linked to a student."] } }
        );
      }
      if (existingRoll === rollNumber) {
        throw makeAuthError(
          409,
          `Roll number ${rollNumber} is already registered. Please sign in instead.`,
          { code: "ALREADY_REGISTERED", fieldErrors: { rollNo: ["Roll number is already registered."] } }
        );
      }
      throw makeAuthError(
        409,
        `College email ${email} is already registered. Please sign in instead.`,
        { code: "ALREADY_REGISTERED", fieldErrors: { email: ["Email is already registered."] } }
      );
    }

    const passwordHash = await bcrypt.hash(validation.data.password, 12);
    const now = new Date();
    const verifiedAt = ghSession.verifiedAt ? new Date(ghSession.verifiedAt) : now;
    const initialStatus = requireApproval ? "pending" : "active";

    const student = await Student.create({
      fullName: validation.data.fullName,
      name: validation.data.fullName,
      rollNumber,
      rollNo: rollNumber,
      universityEmail: email,
      email,
      department: validation.data.department,
      batch: validation.data.batch,
      githubUsername,
      githubId: githubIdStr,
      githubVerified: true,
      githubVerifiedAt: verifiedAt,
      ownershipVerifiedAt: verifiedAt,
      githubFollowers: ghSession.followers || 0,
      publicRepoCount: ghSession.publicRepos || 0,
      avatarUrl: ghSession.avatarUrl || "",
      avatar: ghSession.avatarUrl || "",
      bio: ghSession.bio || "",
      trackAllPublicRepos: true,
      passwordHash,
      status: initialStatus,
      isActive: true,
      consentGiven: true,
      consentAt: now,
      registeredAt: now,
      lastLoginAt: initialStatus === "active" ? now : null,
      syncStatus: "pending",
      tokenVersion: 0,
    });

    if (ghSession.encryptedAccessToken) {
      try {
        const account = await GithubAccount.create({
          studentId: student._id,
          githubId: githubIdStr,
          username: githubUsername,
          displayName: ghSession.displayName || validation.data.fullName,
          avatarUrl: ghSession.avatarUrl || "",
          profileUrl: ghSession.profileUrl || `https://github.com/${githubUsername}`,
          email: ghSession.email || email,
          accessToken: ghSession.encryptedAccessToken,
          refreshToken: ghSession.encryptedRefreshToken || null,
          tokenExpiresAt: ghSession.tokenExpiresAt ? new Date(ghSession.tokenExpiresAt) : null,
          scope: ["read:user", "user:email"],
          totalPublicRepos: ghSession.publicRepos || 0,
          bio: ghSession.bio || "",
          isActive: true,
        });
        student.githubAccountId = account._id;
        await student.save();
      } catch (ghErr) {
        logger.warn(`GithubAccount create notice during self-registration: ${ghErr.message}`);
      }
    }

    try {
      await AuditLog.create({
        actorId: student._id,
        actorRole: "student",
        action: "STUDENT_SELF_REGISTERED",
        targetType: "Student",
        targetId: student._id.toString(),
        details: {
          rollNo: rollNumber,
          email,
          githubUsername,
          githubId: githubIdStr,
          status: initialStatus,
          consentGiven: true,
        },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    // Immediately enqueue initial GitHub sync (repos, commits, PRs, issues, languages, contribution calendar)
    let syncDispatch = { queued: false, jobId: null };
    try {
      syncDispatch = await dispatchInitialSync(student._id, { mode: "initial" });
    } catch (syncErr) {
      logger.warn(`Initial sync dispatch notice for ${rollNumber}: ${syncErr.message}`);
    }

    const token = initialStatus === "active" ? student.generateAuthToken("15m") : null;
    const refreshToken =
      initialStatus === "active"
        ? jwt.sign(
            { id: student._id, type: "student", role: "student", tokenVersion: 0 },
            env.JWT_SECRET,
            { expiresIn: "7d" }
          )
        : null;

    return {
      student: {
        id: student._id.toString(),
        name: student.fullName,
        rollNo: student.rollNumber,
        email: student.universityEmail,
        role: "student",
        status: initialStatus,
        department: student.department,
        batch: student.batch,
        githubId: student.githubId,
        githubUsername: student.githubUsername,
        githubVerified: Boolean(student.githubVerified),
        avatarUrl: student.avatarUrl,
        syncStatus: student.syncStatus,
      },
      pendingApproval: initialStatus === "pending",
      redirectTo: initialStatus === "pending" ? "/pending-approval" : "/student/home",
      syncDispatched: syncDispatch,
      token,
      refreshToken,
    };
  }

  /**
   * Unified login (POST /api/auth/login):
   * Server resolves real role (admin/faculty/coordinator vs student) from DB,
   * ignoring client-selected tab hints other than returning portalMismatch for toast UX.
   */
  async loginUnified(payload, reqMeta = {}) {
    const UnifiedLoginSchema = z.object({
      identifier: z
        .string({ required_error: "Email, roll number, or username is required" })
        .trim()
        .min(1, "Email, roll number, or username is required"),
      password: z
        .string({ required_error: "Password is required" })
        .min(1, "Password is required"),
      portalHint: z.enum(["student", "staff", "admin"]).optional(),
    });

    const validation = UnifiedLoginSchema.safeParse({
      identifier: payload?.identifier ?? payload?.email ?? payload?.username ?? payload?.rollNo ?? "",
      password: payload?.password ?? "",
      portalHint: payload?.portalHint,
    });

    if (!validation.success) {
      throw makeAuthError(422, "Please fix the validation errors below.", {
        fieldErrors: formatZodFieldErrors(validation.error),
      });
    }

    const rawId = validation.data.identifier;
    const lowerId = rawId.toLowerCase();
    const upperId = rawId.toUpperCase();
    const portalHint = validation.data.portalHint || null;

    // 1. Check Staff first when identifier matches username or institutional email
    const [staff, student] = await Promise.all([
      Staff.findOne({ $or: [{ username: lowerId }, { email: lowerId }] }).select("+password"),
      Student.findOne({
        $and: [
          {
            $or: [
              { rollNo: upperId },
              { rollNumber: upperId },
              { email: lowerId },
              { universityEmail: lowerId },
            ],
          },
          { deletedAt: null },
        ],
      }).select("+passwordHash"),
    ]);

    if (!staff && !student) {
      await bcrypt.compare(validation.data.password, DUMMY_BCRYPT_HASH);
      throw makeAuthError(401, "Invalid credentials. Check your identifier and password.", {
        code: "INVALID_CREDENTIALS",
      });
    }

    // Prefer Staff if staff account exists (or if portalHint === "staff" and staff exists)
    if (staff && (!student || portalHint !== "student" || (await staff.comparePassword(validation.data.password)))) {
      if (staff.isLocked()) {
        throw makeAuthError(
          423,
          "Account is temporarily locked due to too many failed attempts. Please try again after 15 minutes.",
          { code: "LOCKED" }
        );
      }
      if (!staff.isActive) {
        throw makeAuthError(403, "Account has been deactivated. Contact an administrator.", {
          code: "SUSPENDED",
        });
      }

      const staffMatch = await staff.comparePassword(validation.data.password);
      if (staffMatch) {
        staff.failedLoginAttempts = 0;
        staff.lockUntil = null;
        staff.lastLoginAt = new Date();
        await staff.save();

        try {
          await AuditLog.create({
            actorId: staff._id,
            actorRole: staff.role,
            action: "STAFF_LOGIN_SUCCESS",
            targetType: "Staff",
            targetId: staff._id.toString(),
            details: { username: staff.username, role: staff.role },
            ipAddress: reqMeta.ip || "",
            userAgent: reqMeta.userAgent || "",
          });
        } catch (_) {}

        const token = staff.generateAuthToken("15m");
        const refreshToken = jwt.sign(
          {
            id: staff._id,
            role: staff.role,
            username: staff.username,
            type: "staff",
            tokenVersion: staff.tokenVersion || 0,
          },
          env.JWT_SECRET,
          { expiresIn: "7d" }
        );

        const portalMismatch = portalHint === "student";
        return {
          user: {
            id: staff._id.toString(),
            _id: staff._id,
            name: staff.name,
            username: staff.username,
            email: staff.email,
            role: staff.role,
            department: staff.department,
            mustChangePassword: Boolean(staff.mustChangePassword),
            isActive: staff.isActive,
          },
          role: staff.role,
          redirectTo: "/admin/dashboard",
          portalMismatch,
          token,
          refreshToken,
        };
      }

      // If no matching student exists, record staff failure and return 401
      if (!student) {
        staff.failedLoginAttempts = (staff.failedLoginAttempts || 0) + 1;
        const lockedNow = staff.failedLoginAttempts >= 5;
        if (lockedNow) staff.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
        await staff.save();
        if (lockedNow) {
          throw makeAuthError(
            423,
            "Account is locked for 15 minutes due to 5 consecutive failed attempts.",
            { code: "LOCKED" }
          );
        }
        throw makeAuthError(401, "Invalid credentials. Check your identifier and password.", {
          code: "INVALID_CREDENTIALS",
        });
      }
    }

    // 2. Authenticate Student record
    if (student.status === "suspended" || student.status === "inactive" || student.isActive === false) {
      throw makeAuthError(
        403,
        "Your student account is suspended. Contact your administrator.",
        { code: "SUSPENDED" }
      );
    }

    if (student.status === "pending") {
      throw makeAuthError(
        403,
        "Your account is pending department administrator approval.",
        { code: "PENDING_APPROVAL" }
      );
    }

    if (!student.passwordHash) {
      throw makeAuthError(
        401,
        "No password is set on this account yet. Please register or sign in with GitHub.",
        { code: "NOT_REGISTERED" }
      );
    }

    if (student.isLocked()) {
      const minutesLeft = Math.max(
        1,
        Math.ceil((student.lockUntil.getTime() - Date.now()) / 60000)
      );
      throw makeAuthError(423, `Too many attempts. Try again in ${minutesLeft} min.`, {
        code: "LOCKED",
      });
    }

    const isMatch = await student.comparePassword(validation.data.password);
    if (!isMatch) {
      const nextAttempts = (student.failedAttempts || 0) + 1;
      if (nextAttempts >= 5) {
        student.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
        student.failedAttempts = 0;
      } else {
        student.failedAttempts = nextAttempts;
      }
      await student.save();

      try {
        await AuditLog.create({
          actorId: student._id,
          actorRole: "student",
          action: nextAttempts >= 5 ? "STUDENT_ACCOUNT_LOCKOUT" : "STUDENT_LOGIN_FAILURE",
          targetType: "Student",
          targetId: student._id.toString(),
          details: { rollNo: student.rollNumber || student.rollNo, locked: nextAttempts >= 5 },
          ipAddress: reqMeta.ip || "",
          userAgent: reqMeta.userAgent || "",
        });
      } catch (_) {}

      throw makeAuthError(401, "Invalid credentials. Check your identifier and password.", {
        code: "INVALID_CREDENTIALS",
      });
    }

    if (!student.githubVerified && !student.githubId) {
      throw makeAuthError(
        403,
        "Your GitHub account is not verified yet. Sign in with GitHub to complete verification.",
        { code: "GITHUB_UNVERIFIED" }
      );
    }

    student.failedAttempts = 0;
    student.lockUntil = null;
    student.lastLoginAt = new Date();
    if (student.status === "enrolled") {
      student.status = "active";
      student.isActive = true;
    }
    await student.save();

    try {
      await AuditLog.create({
        actorId: student._id,
        actorRole: "student",
        action: "STUDENT_LOGIN_SUCCESS",
        targetType: "Student",
        targetId: student._id.toString(),
        details: { rollNo: student.rollNumber || student.rollNo },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    const token = student.generateAuthToken("15m");
    const refreshToken = jwt.sign(
      { id: student._id, type: "student", role: "student", tokenVersion: student.tokenVersion || 0 },
      env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    const portalMismatch = portalHint === "staff" || portalHint === "admin";
    return {
      user: {
        id: student._id.toString(),
        _id: student._id,
        name: student.fullName || student.name,
        rollNo: student.rollNumber || student.rollNo,
        email: student.universityEmail || student.email,
        username: student.githubUsername,
        avatar: student.avatarUrl || student.avatar || "",
        role: "student",
        department: student.department,
        batch: student.batch,
        githubVerified: Boolean(student.githubVerified),
        syncStatus: student.syncStatus,
      },
      student: {
        id: student._id.toString(),
        name: student.fullName || student.name,
        rollNo: student.rollNumber || student.rollNo,
      },
      role: "student",
      redirectTo: "/student/home",
      portalMismatch,
      token,
      refreshToken,
    };
  }

  /**
   * Refreshes short-lived access token from httpOnly refreshToken cookie
   */
  async refreshSession(refreshToken) {
    if (!refreshToken) {
      throw makeAuthError(401, "Refresh token missing.", { code: "NO_REFRESH_TOKEN" });
    }
    let decoded;
    try {
      decoded = jwt.verify(refreshToken, env.JWT_SECRET);
    } catch {
      throw makeAuthError(401, "Session expired. Please log in again.", { code: "SESSION_EXPIRED" });
    }

    const isStaff = decoded.type === "staff";
    const user = isStaff
      ? await Staff.findById(decoded.id)
      : await Student.findById(decoded.id);

    if (!user || (!isStaff && user.deletedAt) || !user.isActive) {
      throw makeAuthError(401, "Account no longer active.", { code: "INVALID_SESSION" });
    }
    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion || 0)) {
      throw makeAuthError(401, "Session signed out. Please log in again.", { code: "SESSION_REVOKED" });
    }

    const accessToken = user.generateAuthToken("15m");
    return { accessToken, role: user.role };
  }

  /**
   * Generates a password reset token for Student or Staff without leaking existence
   */
  async forgotPassword(identifier, reqMeta = {}) {
    const clean = String(identifier || "").trim();
    if (!clean) {
      throw makeAuthError(422, "Please provide your email, roll number, or username.", {
        fieldErrors: { identifier: ["Email, roll number, or username is required"] },
      });
    }

    const lower = clean.toLowerCase();
    const upper = clean.toUpperCase();

    const [staff, student] = await Promise.all([
      Staff.findOne({ $or: [{ username: lower }, { email: lower }] }),
      Student.findOne({
        $and: [
          {
            $or: [
              { rollNo: upper },
              { rollNumber: upper },
              { email: lower },
              { universityEmail: lower },
            ],
          },
          { deletedAt: null },
        ],
      }),
    ]);

    const target = staff || student;
    if (target) {
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      target.resetPasswordTokenHash = tokenHash;
      target.resetPasswordExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await target.save();

      const resetUrl = `${env.CLIENT_URL.replace(/\/+$/, "")}/reset-password?token=${rawToken}`;
      logger.info(`[PASSWORD RESET] Issued 30m reset token for ${target.email || target.universityEmail || target.username}`);

      // Note: When SMTP transport is configured, dispatch email here. In dev/preview, never leak via HTTP in production.
      try {
        await AuditLog.create({
          actorId: target._id,
          actorRole: target.role || "student",
          action: "PASSWORD_RESET_REQUESTED",
          targetType: staff ? "Staff" : "Student",
          targetId: target._id.toString(),
          ipAddress: reqMeta.ip || "",
          userAgent: reqMeta.userAgent || "",
        });
      } catch (_) {}

      return {
        message: "If an account matches that identifier, password reset instructions have been issued.",
        ...(env.isDevelopment ? { devResetUrl: resetUrl } : {}),
      };
    }

    return {
      message: "If an account matches that identifier, password reset instructions have been issued.",
    };
  }

  /**
   * Resets password using 30-min reset token and revokes all existing sessions
   */
  async resetPassword(payload, reqMeta = {}) {
    const ResetSchema = z
      .object({
        token: z.string().trim().min(10, "Invalid or missing reset token"),
        password: z
          .string()
          .min(8, "Password must be at least 8 characters long")
          .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
          .regex(/[a-z]/, "Password must contain at least one lowercase letter")
          .regex(/[0-9]/, "Password must contain at least one number"),
        confirmPassword: z.string().min(1, "Please confirm your password"),
      })
      .refine((d) => d.password === d.confirmPassword, {
        path: ["confirmPassword"],
        message: "Passwords do not match",
      });

    const parsed = ResetSchema.safeParse({
      token: payload?.token || "",
      password: payload?.password || "",
      confirmPassword: payload?.confirmPassword || "",
    });
    if (!parsed.success) {
      throw makeAuthError(422, "Please fix the validation errors below.", {
        fieldErrors: formatZodFieldErrors(parsed.error),
      });
    }

    const tokenHash = crypto.createHash("sha256").update(parsed.data.token).digest("hex");
    const now = new Date();

    const staff = await Staff.findOne({
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpiresAt: { $gt: now },
    }).select("+password +resetPasswordTokenHash +resetPasswordExpiresAt");

    if (staff) {
      if (parsed.data.password.length < 12) {
        throw makeAuthError(422, "Staff passwords must be at least 12 characters long.", {
          fieldErrors: { password: ["Staff passwords require at least 12 characters."] },
        });
      }
      staff.password = await bcrypt.hash(parsed.data.password, 12);
      staff.mustChangePassword = false;
      staff.resetPasswordTokenHash = null;
      staff.resetPasswordExpiresAt = null;
      staff.failedLoginAttempts = 0;
      staff.lockUntil = null;
      staff.tokenVersion = (staff.tokenVersion || 0) + 1;
      await staff.save();
      return { message: "Password has been reset. You can now sign in." };
    }

    const student = await Student.findOne({
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpiresAt: { $gt: now },
      deletedAt: null,
    }).select("+passwordHash +resetPasswordTokenHash +resetPasswordExpiresAt");

    if (!student) {
      throw makeAuthError(400, "Reset link is invalid or has expired.", {
        code: "INVALID_RESET_TOKEN",
      });
    }

    student.passwordHash = await bcrypt.hash(parsed.data.password, 12);
    student.resetPasswordTokenHash = null;
    student.resetPasswordExpiresAt = null;
    student.failedAttempts = 0;
    student.lockUntil = null;
    student.tokenVersion = (student.tokenVersion || 0) + 1;
    await student.save();

    try {
      await AuditLog.create({
        actorId: student._id,
        actorRole: "student",
        action: "PASSWORD_RESET_COMPLETED",
        targetType: "Student",
        targetId: student._id.toString(),
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return { message: "Password has been reset. You can now sign in." };
  }

  /**
   * Invalidates all active access and refresh tokens across every device
   */
  async logoutEverywhere(user, reqMeta = {}) {
    if (!user) throw new ApiError(401, "Authentication required.");
    const isStaff = user.constructor?.modelName === "Staff" || ["admin", "faculty", "coordinator"].includes(user.role);
    const model = isStaff ? Staff : Student;
    await model.findByIdAndUpdate(user._id, { $inc: { tokenVersion: 1 } });

    try {
      await AuditLog.create({
        actorId: user._id,
        actorRole: user.role || "student",
        action: "LOGOUT_EVERYWHERE",
        targetType: isStaff ? "Staff" : "Student",
        targetId: user._id.toString(),
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return { message: "Signed out of all active devices." };
  }

  async registerStudentAccount(payload, reqMeta = {}) {
    return this.registerSelfServiceStudent(payload, payload?._githubRegToken || null, reqMeta);
  }

  async loginStudent(payload, reqMeta = {}) {
    return this.loginUnified({ ...payload, portalHint: payload?.portalHint || "student" }, reqMeta);
  }

  async register(data, reqMeta = {}) {
    return this.registerSelfServiceStudent(data, data?._githubRegToken || null, reqMeta);
  }

  async login(emailOrUsername, password, reqMeta = {}) {
    return this.loginUnified({ identifier: emailOrUsername, password }, reqMeta);
  }

  async getCurrentUser(user) {
    if (!user) {
      throw new ApiError(401, "Authentication required.");
    }

    // If Staff
    if (
      user.constructor.modelName === "Staff" ||
      ["admin", "faculty", "coordinator"].includes(user.role)
    ) {
      const freshStaff = await Staff.findById(user._id);
      if (!freshStaff) throw new ApiError(404, "Staff profile not found.");
      return {
        id: freshStaff._id.toString(),
        _id: freshStaff._id,
        name: freshStaff.name,
        username: freshStaff.username,
        email: freshStaff.email,
        role: freshStaff.role,
        department: freshStaff.department,
        mustChangePassword: Boolean(freshStaff.mustChangePassword),
        isActive: freshStaff.isActive,
        year: 0,
        section: freshStaff.department || "General",
        activityDays: 0,
        projects: 0,
        skills: [],
      };
    }

    // If Student
    const student = await Student.findById(user._id || user);
    if (!student) {
      throw new ApiError(404, "User profile not found.");
    }

    let githubAccount = null;
    if (student.githubAccountId) {
      githubAccount = await GithubAccount.findById(student.githubAccountId);
    }

    return {
      ...student.toJSON(),
      id: student._id.toString(),
      githubAccount: githubAccount
        ? {
            username: githubAccount.username,
            avatarUrl: githubAccount.avatarUrl,
            syncStatus: githubAccount.syncStatus,
            lastSyncedAt: githubAccount.lastSyncedAt,
            totalPublicRepos: githubAccount.totalPublicRepos,
          }
        : null,
    };
  }
}

export const authService = new AuthService();
