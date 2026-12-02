import crypto from "crypto";
import axios from "axios";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Student } from "../../models/Student.js";
import { Staff } from "../../models/Staff.js";
import { GithubAccount } from "../../models/GithubAccount.js";
import { AuditLog } from "../../models/AuditLog.js";
import { ApiError } from "../../utils/ApiError.js";
import { env } from "../../config/env.js";
import { encryptToken, decryptToken } from "../../utils/encryptToken.js";
import { dispatchInitialSync } from "../../queues/github.queue.js";
import { logger } from "../../utils/logger.js";

const DUMMY_BCRYPT_HASH = bcrypt.hashSync("TimingEqualizerDummy#2026!", 12);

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
   * Generates the GitHub OAuth authorization URL with a random CSRF state
   */
  /**
   * Generates the GitHub OAuth authorization URL with CSRF state and PKCE challenge
   */
  getGithubAuthorizeUrl() {
    const state = crypto.randomBytes(24).toString("hex");
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");

    const baseUrl = "https://github.com/login/oauth/authorize";
    const redirectUri = `${env.CLIENT_URL.replace(/:\d+$/, ":5000")}/api/auth/github/callback`;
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
    };
  }

  /**
   * Handles GitHub OAuth callback for the student account claim flow.
   * Looks up a registered Student by githubId OR case-insensitive githubUsername.
   * If not found -> error=not_registered (NEVER creates a student).
   * If deactivated -> error=suspended.
   * If active -> sets githubId, marks githubVerified=true and ownershipVerifiedAt on first claim,
   * encrypts token, issues session, and writes an AuditLog.
   */
  async handleGithubCallback(code, state, cookieState, cookieVerifier, reqMeta = {}) {
    if (!state || !cookieState || state !== cookieState) {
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

    // 2. Fetch authenticated GitHub user profile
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

    // 3. Look up registered Student by githubId OR case-insensitive githubUsername
    let student = await Student.findOne({
      $or: [
        { githubId: githubIdStr },
        { githubUsername: loginLower },
        { githubUsername: new RegExp(`^${githubUser.login}$`, "i") },
      ],
    });

    // 4. NOT REGISTERED: Never create student from OAuth callback!
    if (!student) {
      await AuditLog.create({
        actorId: null,
        action: "STUDENT_CLAIM_FAILED_UNREGISTERED",
        targetType: "Student",
        details: {
          githubUsername: githubUser.login,
          githubId: githubIdStr,
        },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });

      return {
        redirectError: "not_registered",
      };
    }

    // 5. SUSPENDED / INACTIVE: Block access
    if (student.status === "inactive" || student.isActive === false) {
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

    // 6. FOUND AND ACTIVE: Update verification and claim status
    const isFirstClaim = !student.githubVerified || !student.ownershipVerifiedAt;
    student.githubId = githubIdStr;
    student.githubVerified = true;
    if (!student.ownershipVerifiedAt) {
      student.ownershipVerifiedAt = new Date();
    }
    if (!student.avatarUrl && githubUser.avatar_url) {
      student.avatarUrl = githubUser.avatar_url;
      student.avatar = githubUser.avatar_url;
    }
    if (!student.bio && githubUser.bio) {
      student.bio = githubUser.bio;
    }

    // Store encrypted tokens (AES-256-GCM) in GithubAccount only if user access is needed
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

    // 7. Issue session: 15m JWT + 7d refresh token
    const token = student.generateAuthToken("15m");
    const refreshToken = jwt.sign(
      { id: student._id, type: "student", role: "student" },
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
   * Change password for Staff
   */
  async changePassword(userId, { currentPassword, newPassword }, reqMeta = {}) {
    const ChangePasswordSchema = z.object({
      currentPassword: z
        .string({ required_error: "Current password is required" })
        .min(1, "Current password is required"),
      newPassword: z
        .string({ required_error: "New password is required" })
        .min(12, "New password must be at least 12 characters long"),
    });

    const parsed = ChangePasswordSchema.parse({ currentPassword, newPassword });

    let staff = await Staff.findById(userId).select("+password");
    if (!staff) {
      throw new ApiError(404, "User account not found.");
    }

    const isMatch = await staff.comparePassword(parsed.currentPassword);
    if (!isMatch) {
      throw new ApiError(400, "Current password does not match.");
    }

    const hashedPassword = await bcrypt.hash(parsed.newPassword, 12);
    staff.password = hashedPassword;
    staff.mustChangePassword = false;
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

  async registerStudentAccount(payload, reqMeta = {}) {
    const RegisterSchema = z
      .object({
        rollNo: z
          .string({ required_error: "Roll number is required" })
          .trim()
          .min(1, "Roll number is required"),
        email: z
          .string({ required_error: "College email is required" })
          .trim()
          .toLowerCase()
          .email("Please provide a valid college email address"),
        password: z
          .string({ required_error: "Password is required" })
          .min(8, "Password must be at least 8 characters long")
          .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
          .regex(/[a-z]/, "Password must contain at least one lowercase letter")
          .regex(/[0-9]/, "Password must contain at least one number"),
        confirmPassword: z
          .string({ required_error: "Please confirm your password" })
          .min(1, "Please confirm your password"),
      })
      .refine((data) => data.password === data.confirmPassword, {
        path: ["confirmPassword"],
        message: "Passwords do not match",
      });

    const validation = RegisterSchema.safeParse({
      rollNo: payload?.rollNo ?? payload?.rollNumber ?? "",
      email: payload?.email ?? payload?.universityEmail ?? "",
      password: payload?.password ?? "",
      confirmPassword: payload?.confirmPassword ?? "",
    });

    if (!validation.success) {
      throw makeAuthError(422, "Please fix the validation errors below.", {
        fieldErrors: formatZodFieldErrors(validation.error),
      });
    }

    const rollNo = validation.data.rollNo.toUpperCase();
    const email = validation.data.email.toLowerCase();

    const student = await Student.findOne({
      $and: [
        { $or: [{ rollNo }, { rollNumber: rollNo }] },
        { $or: [{ email }, { universityEmail: email }] },
        { deletedAt: null },
      ],
    }).select("+passwordHash");

    if (!student) {
      try {
        await AuditLog.create({
          actorId: null,
          actorRole: "anonymous",
          action: "STUDENT_REGISTER_NOT_ENROLLED",
          targetType: "Student",
          targetId: rollNo,
          details: { rollNo, email },
          ipAddress: reqMeta.ip || "",
          userAgent: reqMeta.userAgent || "",
        });
      } catch (_) {}

      throw makeAuthError(
        403,
        "We couldn't find an enrolment for this roll number and email. Ask your department admin to enroll you.",
        { code: "NOT_ENROLLED" }
      );
    }

    if (student.status === "suspended" || student.status === "inactive" || student.isActive === false) {
      throw makeAuthError(
        403,
        "Your student account is suspended. Please contact your department administrator.",
        { code: "SUSPENDED" }
      );
    }

    if (student.passwordHash) {
      throw makeAuthError(
        409,
        "You're already registered. Log in instead.",
        { code: "ALREADY_REGISTERED" }
      );
    }

    const passwordHash = await bcrypt.hash(validation.data.password, 12);
    const now = new Date();
    student.passwordHash = passwordHash;
    student.status = "active";
    student.isActive = true;
    student.registeredAt = now;
    student.lastLoginAt = now;
    student.failedAttempts = 0;
    student.lockUntil = null;
    await student.save();

    try {
      await AuditLog.create({
        actorId: student._id,
        actorRole: "student",
        action: "STUDENT_PASSWORD_REGISTERED",
        targetType: "Student",
        targetId: student._id.toString(),
        details: {
          rollNo: student.rollNumber || student.rollNo,
          email: student.universityEmail || student.email,
        },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    const token = student.generateAuthToken("7d");
    const refreshToken = jwt.sign(
      { id: student._id, type: "student", role: "student" },
      env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    return {
      student: {
        id: student._id.toString(),
        name: student.fullName || student.name,
        rollNo: student.rollNumber || student.rollNo,
      },
      token,
      refreshToken,
    };
  }

  async loginStudent(payload, reqMeta = {}) {
    const StudentLoginSchema = z.object({
      identifier: z
        .string({ required_error: "Roll number or email is required" })
        .trim()
        .min(1, "Roll number or email is required"),
      password: z
        .string({ required_error: "Password is required" })
        .min(1, "Password is required"),
    });

    const validation = StudentLoginSchema.safeParse({
      identifier: payload?.identifier ?? payload?.email ?? payload?.rollNo ?? "",
      password: payload?.password ?? "",
    });

    if (!validation.success) {
      throw makeAuthError(422, "Please fix the validation errors below.", {
        fieldErrors: formatZodFieldErrors(validation.error),
      });
    }

    const rawId = validation.data.identifier;
    const upperId = rawId.toUpperCase();
    const lowerId = rawId.toLowerCase();

    const student = await Student.findOne({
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
    }).select("+passwordHash");

    if (!student) {
      // Equalise timing on unknown identifiers without revealing existence
      await bcrypt.compare(validation.data.password, DUMMY_BCRYPT_HASH);
      throw makeAuthError(
        401,
        "Roll number/email or password is incorrect.",
        { code: "INVALID_CREDENTIALS" }
      );
    }

    if (student.status === "suspended" || student.status === "inactive" || student.isActive === false) {
      throw makeAuthError(
        403,
        "Your student account is suspended. Contact your administrator.",
        { code: "SUSPENDED" }
      );
    }

    if (!student.passwordHash) {
      throw makeAuthError(
        401,
        "You're enrolled but haven't registered yet. Use Register to set your password.",
        { code: "NOT_REGISTERED" }
      );
    }

    if (student.isLocked()) {
      const minutesLeft = Math.max(
        1,
        Math.ceil((student.lockUntil.getTime() - Date.now()) / 60000)
      );
      throw makeAuthError(
        423,
        `Too many attempts. Try again in ${minutesLeft} min.`,
        { code: "LOCKED" }
      );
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
          details: {
            rollNo: student.rollNumber || student.rollNo,
            locked: nextAttempts >= 5,
          },
          ipAddress: reqMeta.ip || "",
          userAgent: reqMeta.userAgent || "",
        });
      } catch (_) {}

      throw makeAuthError(
        401,
        "Roll number/email or password is incorrect.",
        { code: "INVALID_CREDENTIALS" }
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
        details: {
          rollNo: student.rollNumber || student.rollNo,
        },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    const token = student.generateAuthToken("7d");
    const refreshToken = jwt.sign(
      { id: student._id, type: "student", role: "student" },
      env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    return {
      student: {
        id: student._id.toString(),
        name: student.fullName || student.name,
        rollNo: student.rollNumber || student.rollNo,
      },
      token,
      refreshToken,
    };
  }

  async register(data, reqMeta = {}) {
    return this.registerStudentAccount(data, reqMeta);
  }

  async login(emailOrUsername, password, reqMeta = {}) {
    return this.loginStudent({ identifier: emailOrUsername, password }, reqMeta);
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
