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
import { OAuthState } from "../../models/OAuthState.js";
import { PendingRegistration } from "../../models/PendingRegistration.js";
import { getRedisClient } from "../../config/redis.js";
import { normalizeGithubHandle } from "../github/github.service.js";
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
  return env.COOKIE_SECRET || env.SESSION_SECRET || env.JWT_SECRET;
}

export function signRegIdCookie(registrationId) {
  const payload = `${String(registrationId)}.${Date.now()}`;
  const sig = crypto
    .createHmac("sha256", getOAuthStateSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifyRegIdCookie(cookieVal) {
  if (!cookieVal || typeof cookieVal !== "string") return null;
  const parts = cookieVal.split(".");
  if (parts.length !== 3) return null;
  const [regId, tsStr, sig] = parts;
  if (!regId || !tsStr || !sig) return null;
  const payload = `${regId}.${tsStr}`;
  const expected = crypto
    .createHmac("sha256", getOAuthStateSecret())
    .update(payload)
    .digest("hex");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  const ts = Number(tsStr);
  if (!ts || Date.now() - ts > 35 * 60 * 1000) return null;
  return regId;
}

function signOAuthState(mode = "login", delivery = "popup") {
  const payload = {
    n: crypto.randomBytes(24).toString("hex"),
    m: mode === "register" ? "register" : "login",
    d: delivery === "redirect" ? "r" : "p",
    ts: Date.now(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getOAuthStateSecret())
    .update(encoded)
    .digest("hex");
  return `${encoded}.${sig}`;
}

export function decodeOAuthStateHint(stateToken) {
  try {
    if (!stateToken || typeof stateToken !== "string") return { intent: "login", delivery: "popup" };
    const encoded = stateToken.split(".")[0];
    if (!encoded) return { intent: "login", delivery: "popup" };
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    return {
      intent: parsed?.m === "register" ? "register" : "login",
      delivery: parsed?.d === "r" ? "redirect" : "popup",
    };
  } catch {
    return { intent: "login", delivery: "popup" };
  }
}

async function storeOAuthState(record) {
  const ttlSeconds = 10 * 60;
  // Store in Redis when actively connected
  try {
    const redis = getRedisClient();
    if (redis && redis.status === "ready") {
      await redis.set(`oauth:state:${record.state}`, JSON.stringify(record), "EX", ttlSeconds);
    }
  } catch (err) {
    logger.warn(`Redis OAuth state store notice: ${err.message}`);
  }

  // Always store in MongoDB TTL collection so serverless single-use works with or without Redis
  await OAuthState.create({
    state: record.state,
    intent: record.intent,
    registrationId: record.registrationId || "",
    consentGiven: Boolean(record.consentGiven),
    typedUsername: record.typedUsername || "",
    codeVerifier: record.codeVerifier || "",
    redirectUri: record.redirectUri,
    clientOrigin: record.clientOrigin,
    delivery: record.delivery || "popup",
    expiresAt: new Date(Date.now() + ttlSeconds * 1000),
  });
}

async function consumeOAuthState(stateToken) {
  if (!stateToken || typeof stateToken !== "string") return null;

  // 1. Verify HMAC integrity & 10-min timestamp window first
  const hmacParsed = verifyOAuthState(stateToken);
  if (!hmacParsed) return null;

  let record = null;

  // 2. Atomically consume single-use state from MongoDB (primary durable store across serverless)
  const doc = await OAuthState.findOneAndDelete({
    state: stateToken,
    expiresAt: { $gt: new Date() },
  }).lean();

  if (doc) {
    record = {
      state: doc.state,
      intent: doc.intent,
      registrationId: doc.registrationId || "",
      consentGiven: Boolean(doc.consentGiven),
      typedUsername: doc.typedUsername || "",
      codeVerifier: doc.codeVerifier || "",
      redirectUri: doc.redirectUri,
      clientOrigin: doc.clientOrigin,
      delivery: doc.delivery || "popup",
      createdAt: doc.createdAt,
    };
  }

  // 3. Also atomically check/remove from Redis if connected
  try {
    const redis = getRedisClient();
    if (redis && redis.status === "ready") {
      const redisRaw = await redis.getdel(`oauth:state:${stateToken}`);
      if (!record && redisRaw) {
        record = JSON.parse(redisRaw);
      }
    }
  } catch (err) {
    logger.warn(`Redis OAuth state consume notice: ${err.message}`);
  }

  return record;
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

function makeAuthError(statusCode, message, { code, fieldErrors, errorsList } = {}) {
  const err = new ApiError(statusCode, message);
  if (code) err.code = code;
  if (fieldErrors) err.fieldErrors = fieldErrors;
  if (errorsList) err.errorsList = errorsList;
  return err;
}

function formatZodErrorsList(zodError) {
  return (zodError.issues || zodError.errors || []).map((issue) => ({
    field: String(issue.path?.[0] || "_form"),
    message: issue.message,
  }));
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
   * Generates the GitHub OAuth authorization URL with single-use state & PKCE challenge
   */
  async getGithubAuthorizeUrl(options = {}) {
    const intent = (options.intent || options.mode) === "register" ? "register" : "login";
    const delivery = options.delivery === "redirect" ? "redirect" : "popup";
    const typedUsername = normalizeGithubHandle(options.username || "").toLowerCase();
    const state = signOAuthState(intent, delivery);
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");

    const baseUrl = "https://github.com/login/oauth/authorize";
    const originBase = (options.callbackOrigin || env.CLIENT_URL).replace(/\/+$/, "");
    const redirectUri = env.GITHUB_CALLBACK_URL || `${originBase}/api/auth/github/callback`;
    const clientOrigin = (options.clientOrigin || env.FRONTEND_ORIGIN || env.CLIENT_URL).replace(/\/+$/, "");

    await storeOAuthState({
      state,
      intent,
      registrationId: options.registrationId || "",
      consentGiven: Boolean(options.consentGiven),
      typedUsername,
      codeVerifier,
      redirectUri,
      clientOrigin,
      delivery,
    });

    const params = new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      scope: "read:user user:email",
      redirect_uri: redirectUri,
      allow_signup: "false",
    });

    return {
      url: `${baseUrl}?${params.toString()}`,
      state,
      codeVerifier,
      redirectUri,
      intent,
      mode: intent,
      delivery,
    };
  }

  /**
   * Handles GitHub OAuth callback for both self-registration verification and login.
   * Enforces atomic single-use state consumption, PKCE verification, handle matching, and uniqueness.
   */
  async handleGithubCallback(code, state, cookieState, cookieVerifier, reqMeta = {}) {
    const stateRecord = await consumeOAuthState(state);
    if (!stateRecord) {
      throw makeAuthError(
        400,
        "OAuth verification session expired or already used. Please try again.",
        { code: "STATE_INVALID_OR_REPLAYED" }
      );
    }

    // If browser cookie state is present, also verify it matches to harden CSRF in same-site flows
    if (cookieState && cookieState !== state) {
      throw makeAuthError(
        400,
        "OAuth state mismatch detected. Please start GitHub verification again.",
        { code: "CSRF_MISMATCH" }
      );
    }

    if (!code) {
      throw makeAuthError(400, "Missing authorization code from GitHub.", {
        code: "MISSING_CODE",
      });
    }

    const effectiveVerifier = stateRecord.codeVerifier || cookieVerifier || "";

    // 1. Exchange code for access & refresh tokens (retry once on transient 5xx)
    let tokenData;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await axios.post(
          "https://github.com/login/oauth/access_token",
          {
            client_id: env.GITHUB_CLIENT_ID,
            client_secret: env.GITHUB_CLIENT_SECRET,
            code,
            redirect_uri: stateRecord.redirectUri,
            ...(effectiveVerifier ? { code_verifier: effectiveVerifier } : {}),
          },
          {
            headers: { Accept: "application/json" },
            timeout: 8000,
          }
        );
        tokenData = response.data;
        break;
      } catch (err) {
        const status = err.response?.status;
        if (attempt === 0 && (!status || status >= 500)) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        throw makeAuthError(502, "GitHub is unreachable or rate limited. Try again.", {
          code: "GITHUB_UNREACHABLE",
        });
      }
    }

    if (tokenData?.error) {
      if (tokenData.error === "redirect_uri_mismatch") {
        logger.error(
          `[GITHUB OAUTH] redirect_uri_mismatch! Sent redirect_uri=${stateRecord.redirectUri}. Verify GITHUB_CALLBACK_URL and GitHub OAuth App Authorization callback URL match identically.`
        );
        throw makeAuthError(
          400,
          "GitHub OAuth callback URL mismatch. Contact administrator to align GITHUB_CALLBACK_URL.",
          { code: "REDIRECT_URI_MISMATCH" }
        );
      }
      if (tokenData.error === "access_denied") {
        throw makeAuthError(403, "You denied access on GitHub.", { code: "ACCESS_DENIED" });
      }
      throw makeAuthError(
        400,
        `GitHub OAuth error: ${tokenData.error_description || tokenData.error}`,
        { code: "OAUTH_TOKEN_ERROR" }
      );
    }

    const { access_token, expires_in, refresh_token } = tokenData || {};

    if (!access_token) {
      throw makeAuthError(502, "GitHub is unreachable or rate limited. Try again.", {
        code: "GITHUB_UNREACHABLE",
      });
    }

    // 2. Fetch authenticated GitHub user profile AND verified emails (best-effort for private emails)
    let githubUser;
    try {
      const userRes = await axios.get("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${access_token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "Campus-Tracer/1.0.0",
        },
        timeout: 8000,
      });
      githubUser = userRes.data;
    } catch (err) {
      const status = err.response?.status;
      if (status === 401) {
        throw makeAuthError(401, "GitHub authorization expired. Please retry.", {
          code: "GITHUB_UNAUTHORIZED",
        });
      }
      if (status === 403 || status === 429) {
        throw makeAuthError(429, "GitHub is unreachable or rate limited. Try again.", {
          code: "GITHUB_RATE_LIMITED",
        });
      }
      throw makeAuthError(502, "GitHub is unreachable or rate limited. Try again.", {
        code: "GITHUB_UNREACHABLE",
      });
    }

    let verifiedEmail = githubUser.email ? String(githubUser.email).toLowerCase() : "";
    try {
      const emailsRes = await axios.get("https://api.github.com/user/emails", {
        headers: {
          Authorization: `Bearer ${access_token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "Campus-Tracer/1.0.0",
        },
        timeout: 5000,
      });
      if (Array.isArray(emailsRes.data)) {
        const primary =
          emailsRes.data.find((e) => e.primary && e.verified) ||
          emailsRes.data.find((e) => e.verified);
        if (primary?.email) {
          verifiedEmail = String(primary.email).toLowerCase();
        }
      }
    } catch {
      // Private email scope / unavailable: still succeed cleanly using form college email
    }

    const githubIdStr = String(githubUser.id);
    const loginLower = String(githubUser.login || "").toLowerCase();

    // 3. Enforce typed handle match when student provided a handle in Step 2
    if (
      stateRecord.intent === "register" &&
      stateRecord.typedUsername &&
      stateRecord.typedUsername.toLowerCase() !== loginLower
    ) {
      throw makeAuthError(
        409,
        `The GitHub account you signed in with (@${githubUser.login}) does not match the username you entered (@${stateRecord.typedUsername}).`,
        { code: "USERNAME_MISMATCH" }
      );
    }

    // 4. Look up existing Student strictly by githubId (or unlinked legacy githubUsername)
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

    const verifiedAtIso = new Date().toISOString();
    const publicProfile = {
      id: githubIdStr,
      githubId: githubIdStr,
      login: githubUser.login,
      username: githubUser.login,
      displayName: githubUser.name || githubUser.login,
      name: githubUser.name || githubUser.login,
      avatarUrl: githubUser.avatar_url || "",
      profileUrl: githubUser.html_url || `https://github.com/${githubUser.login}`,
      verifiedEmail,
      publicRepos: githubUser.public_repos ?? 0,
      followers: githubUser.followers ?? 0,
      createdAt: githubUser.created_at || null,
      bio: githubUser.bio || "",
      verifiedAt: verifiedAtIso,
    };

    const buildVerificationToken = () => {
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
          purpose: "register",
          githubId: githubIdStr,
          login: githubUser.login,
          githubUsername: loginLower,
          displayName: publicProfile.name,
          name: publicProfile.name,
          avatarUrl: publicProfile.avatarUrl,
          profileUrl: publicProfile.profileUrl,
          verifiedEmail,
          email: verifiedEmail,
          publicRepos: publicProfile.publicRepos,
          followers: publicProfile.followers,
          createdAt: publicProfile.createdAt,
          bio: publicProfile.bio,
          encryptedAccessToken,
          encryptedRefreshToken,
          tokenExpiresAt: expires_in ? new Date(Date.now() + expires_in * 1000).toISOString() : null,
          verifiedAt: verifiedAtIso,
        },
        env.JWT_SECRET,
        { expiresIn: "15m" }
      );
    };

    // 5A. Self-registration verification flow
    if (stateRecord.intent === "register") {
      // Server-driven PendingRegistration atomic finalization (no browser state relied on across OAuth)
      if (stateRecord.registrationId) {
        const pending = await PendingRegistration.findOne({
          _id: stateRecord.registrationId,
          expiresAt: { $gt: new Date() },
        });
        if (!pending) {
          throw makeAuthError(
            400,
            "Your registration session expired. Please start again.",
            { code: "SESSION_EXPIRED" }
          );
        }

        if (student) {
          throw makeAuthError(
            409,
            "This GitHub account is already linked to another student.",
            { code: "ALREADY_LINKED" }
          );
        }

        const { requireApproval } = await this.getPublicAuthConfig();
        const now = new Date();
        const initialStatus = requireApproval ? "pending" : "active";
        const rollNumber = String(pending.fields.rollNo).toUpperCase();
        const email = String(pending.fields.email).toLowerCase();
        const consentGiven = Boolean(stateRecord.consentGiven || pending.consent);
        const consentAt = pending.consentAt || (consentGiven ? now : null);

        let createdStudent;
        try {
          createdStudent = await Student.create({
            fullName: pending.fields.fullName,
            name: pending.fields.fullName,
            rollNumber,
            rollNo: rollNumber,
            universityEmail: email,
            email,
            department: pending.fields.department || "CSE",
            batch: pending.fields.batch || "2024-2028",
            githubUsername: loginLower,
            githubId: githubIdStr,
            githubVerified: true,
            githubVerifiedAt: now,
            githubCreatedAt: githubUser.created_at ? new Date(githubUser.created_at) : null,
            ownershipVerifiedAt: now,
            githubFollowers: githubUser.followers ?? 0,
            publicRepoCount: githubUser.public_repos ?? 0,
            avatarUrl: githubUser.avatar_url || "",
            avatar: githubUser.avatar_url || "",
            bio: githubUser.bio || "",
            trackAllPublicRepos: true,
            passwordHash: pending.passwordHash,
            role: "student",
            status: initialStatus,
            isActive: true,
            consentGiven,
            consentAt,
            registeredAt: now,
            lastLoginAt: initialStatus === "active" ? now : null,
            syncStatus: "pending",
            tokenVersion: 0,
          });
        } catch (err) {
          if (err?.code === 11000) {
            const keyPattern = err.keyPattern || {};
            if (keyPattern.githubId || keyPattern.githubUsername) {
              throw makeAuthError(409, "This GitHub account is already linked to another student.", {
                code: "ALREADY_LINKED",
              });
            }
            if (keyPattern.rollNumber || keyPattern.rollNo) {
              throw makeAuthError(409, `Roll number ${rollNumber} is already registered.`, {
                code: "DUPLICATE_ENTRY",
              });
            }
            throw makeAuthError(409, `College email ${email} is already registered.`, {
              code: "DUPLICATE_ENTRY",
            });
          }
          throw err;
        }

        // Encrypt & save OAuth token in GithubAccount and delete single-use PendingRegistration
        if (access_token) {
          try {
            const encryptedAccessToken = encryptToken(access_token);
            const encryptedRefreshToken = refresh_token ? encryptToken(refresh_token) : null;
            const tokenExpiresAt = expires_in ? new Date(Date.now() + expires_in * 1000) : null;
            const account = await GithubAccount.create({
              studentId: createdStudent._id,
              githubId: githubIdStr,
              username: loginLower,
              displayName: publicProfile.name,
              avatarUrl: publicProfile.avatarUrl,
              profileUrl: publicProfile.profileUrl,
              email: verifiedEmail || email,
              accessToken: encryptedAccessToken,
              refreshToken: encryptedRefreshToken,
              tokenExpiresAt,
              scope: ["read:user", "user:email"],
              totalPublicRepos: publicProfile.publicRepos,
              bio: publicProfile.bio,
              isActive: true,
            });
            createdStudent.githubAccountId = account._id;
            await createdStudent.save();
          } catch (ghErr) {
            logger.warn(`GithubAccount create notice during pending registration: ${ghErr.message}`);
          }
        }

        await PendingRegistration.deleteOne({ _id: pending._id });

        try {
          await AuditLog.create({
            actorId: createdStudent._id,
            actorRole: "student",
            action: "STUDENT_SELF_REGISTERED",
            targetType: "Student",
            targetId: createdStudent._id.toString(),
            details: {
              rollNo: rollNumber,
              email,
              githubUsername: loginLower,
              githubId: githubIdStr,
              status: initialStatus,
              consentGiven,
            },
            ipAddress: reqMeta.ip || "",
            userAgent: reqMeta.userAgent || "",
          });
        } catch (_) {}

        try {
          await dispatchInitialSync(createdStudent._id, { mode: "initial" });
        } catch (syncErr) {
          logger.warn(`Initial sync dispatch notice for ${rollNumber}: ${syncErr.message}`);
        }

        const token = initialStatus === "active" ? createdStudent.generateAuthToken("15m") : null;
        const refreshToken =
          initialStatus === "active"
            ? jwt.sign(
                { id: createdStudent._id, type: "student", role: "student", tokenVersion: 0 },
                env.JWT_SECRET,
                { expiresIn: "7d" }
              )
            : null;

        return {
          mode: "registered",
          intent: "register",
          delivery: stateRecord.delivery,
          clientOrigin: stateRecord.clientOrigin,
          clearRegId: true,
          pendingApproval: initialStatus === "pending",
          student: createdStudent,
          profile: publicProfile,
          token,
          refreshToken,
          redirectUrl:
            initialStatus === "pending" ? "/pending-approval" : "/student/home?welcome=1",
        };
      }

      if (student) {
        throw makeAuthError(
          409,
          "This GitHub account is already linked to another student.",
          { code: "ALREADY_LINKED" }
        );
      }

      const githubVerificationToken = buildVerificationToken();
      return {
        mode: "register",
        intent: "register",
        delivery: stateRecord.delivery,
        clientOrigin: stateRecord.clientOrigin,
        githubVerificationToken,
        githubRegToken: githubVerificationToken,
        profile: publicProfile,
        redirectUrl: "/register?step=github&verified=1",
      };
    }

    // 5B. Login flow ("Continue with GitHub"): if unlinked, send to /register with "Create your account first"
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

      return {
        mode: "login_unlinked",
        intent: "login",
        delivery: stateRecord.delivery,
        clientOrigin: stateRecord.clientOrigin,
        redirectError: "CREATE_ACCOUNT_FIRST",
        redirectUrl: "/register?error=CREATE_ACCOUNT_FIRST",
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
        intent: "login",
        delivery: stateRecord.delivery,
        clientOrigin: stateRecord.clientOrigin,
      };
    }

    if (student.status === "pending") {
      return {
        redirectUrl: "/pending-approval",
        intent: "login",
        delivery: stateRecord.delivery,
        clientOrigin: stateRecord.clientOrigin,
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
      mode: "login",
      intent: "login",
      delivery: stateRecord.delivery,
      clientOrigin: stateRecord.clientOrigin,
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

    // Attempt token revocation with GitHub application endpoint if configured
    try {
      if (githubAccount?.accessToken && githubAccount.accessToken !== "revoked") {
        const plainToken = decryptToken(githubAccount.accessToken);
        await axios.delete(
          `https://api.github.com/applications/${env.GITHUB_CLIENT_ID}/grant`,
          {
            headers: {
              Accept: "application/vnd.github+json",
              "User-Agent": "Campus-Tracer/1.0.0",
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

    // Remove tokens and deactivate link (if present) while preserving githubId uniqueness constraint
    if (githubAccount) {
      githubAccount.accessToken = "revoked";
      githubAccount.refreshToken = null;
      githubAccount.isActive = false;
      githubAccount.syncStatus = "failed";
      await githubAccount.save();
    }

    student.githubAccountId = null;
    student.githubVerified = false;
    student.githubVerifiedAt = null;
    student.ownershipVerifiedAt = null;
    await student.save();

    // Audit log
    await AuditLog.create({
      actorId: student._id,
      actorRole: student.role,
      action: "DISCONNECT_GITHUB",
      targetType: "Student",
      targetId: student._id.toString(),
      details: {
        githubId: githubAccount?.githubId || student.githubId || "",
        username: githubAccount?.username || student.githubUsername || "",
      },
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
   * Step 1 Server-Driven Registration (POST /api/auth/register/start):
   * Validates fields with Zod, enforces rollNo/email uniqueness (409), hashes password immediately,
   * and creates a 30-min TTL PendingRegistration document so OAuth reloads cannot lose state.
   */
  async startPendingRegistration(payload) {
    const { allowedEmailDomains } = await this.getPublicAuthConfig();
    const rollRegex = new RegExp(
      env.ROLL_NUMBER_REGEX || "^([0-9]{2}[0-9A-Z]{8}|[0-9]{2}[A-Z]{2}[0-9]{3})$",
      "i"
    );

    const StartSchema = z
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
          .regex(rollRegex, "Invalid roll number format (e.g. 24341A05C3, 24341A4231, or 24CS001)"),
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
          errorMap: () => ({ message: "Select a valid department" }),
        }),
        batch: z
          .string({ required_error: "Academic batch is required" })
          .trim()
          .regex(/^\d{4}-\d{4}$/, "Batch must be YYYY-YYYY (e.g. 2024-2028)"),
        password: z
          .string({ required_error: "Password is required" })
          .min(8, "Password must be at least 8 characters long")
          .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
          .regex(/[a-z]/, "Password must contain at least one lowercase letter")
          .regex(/[0-9]/, "Password must contain at least one number"),
        confirmPassword: z.string().optional(),
      })
      .refine((d) => !d.confirmPassword || d.password === d.confirmPassword, {
        path: ["confirmPassword"],
        message: "Passwords do not match",
      });

    const parsed = StartSchema.safeParse({
      fullName: payload?.fullName ?? payload?.name ?? "",
      rollNo: (payload?.rollNo ?? payload?.rollNumber ?? "").toString().trim().toUpperCase(),
      email: (payload?.email ?? payload?.universityEmail ?? "").toString().trim().toLowerCase(),
      department: (payload?.department || "CSE").toString().trim().toUpperCase(),
      batch: (payload?.batch || "2024-2028").toString().trim(),
      password: payload?.password ?? "",
      ...(payload?.confirmPassword !== undefined ? { confirmPassword: payload.confirmPassword } : {}),
    });

    if (!parsed.success) {
      throw makeAuthError(422, "Please fix the highlighted registration fields.", {
        code: "VALIDATION_ERROR",
        fieldErrors: formatZodFieldErrors(parsed.error),
        errorsList: formatZodErrorsList(parsed.error),
      });
    }

    const rollNumber = parsed.data.rollNo.toUpperCase();
    const email = parsed.data.email.toLowerCase();

    const existing = await Student.findOne({
      $and: [
        {
          $or: [
            { rollNumber },
            { rollNo: rollNumber },
            { universityEmail: email },
            { email },
          ],
        },
        { deletedAt: null },
      ],
    })
      .select("rollNumber rollNo universityEmail email")
      .lean();

    if (existing) {
      const existingRoll = (existing.rollNumber || existing.rollNo || "").toUpperCase();
      if (existingRoll === rollNumber) {
        const msg = `Roll number ${rollNumber} is already registered. Please sign in instead.`;
        throw makeAuthError(409, msg, {
          code: "DUPLICATE_ENTRY",
          fieldErrors: { rollNo: [msg] },
          errorsList: [{ field: "rollNo", message: msg }],
        });
      }
      const msg = `College email ${email} is already registered. Please sign in instead.`;
      throw makeAuthError(409, msg, {
        code: "DUPLICATE_ENTRY",
        fieldErrors: { email: [msg] },
        errorsList: [{ field: "email", message: msg }],
      });
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const consentAccepted = Boolean(payload?.consent ?? payload?.consentAccepted);

    const pending = await PendingRegistration.create({
      fields: {
        fullName: parsed.data.fullName,
        rollNo: rollNumber,
        email,
        department: parsed.data.department,
        batch: parsed.data.batch,
      },
      passwordHash,
      consent: consentAccepted,
      consentAt: consentAccepted ? new Date() : null,
      expiresAt,
    });

    const signedRegId = signRegIdCookie(pending._id.toString());
    return {
      registrationId: pending._id.toString(),
      signedRegId,
      expiresAt: expiresAt.toISOString(),
      registration: {
        id: pending._id.toString(),
        ...pending.fields,
        consent: pending.consent,
      },
    };
  }

  /**
   * Inspects pending registration from signed reg_id cookie (GET /api/auth/register/status)
   */
  async getRegistrationStatus(signedRegCookie) {
    const regId = verifyRegIdCookie(signedRegCookie);
    if (!regId) {
      return { state: "none", clearCookie: Boolean(signedRegCookie) };
    }
    const pending = await PendingRegistration.findOne({
      _id: regId,
      expiresAt: { $gt: new Date() },
    })
      .select("-passwordHash")
      .lean();
    if (!pending) {
      return { state: "none", clearCookie: true };
    }
    return {
      state: "pending",
      registration: {
        id: pending._id.toString(),
        fullName: pending.fields.fullName,
        rollNo: pending.fields.rollNo,
        email: pending.fields.email,
        department: pending.fields.department,
        batch: pending.fields.batch,
        consent: Boolean(pending.consent),
        expiresAt: pending.expiresAt,
      },
    };
  }

  /**
   * Verifies active PendingRegistration for OAuth start and optionally records consent tick
   */
  async verifyPendingRegistrationCookie(signedRegCookie, consentTicked = false) {
    const regId = verifyRegIdCookie(signedRegCookie);
    if (!regId) return null;
    const pending = await PendingRegistration.findOne({
      _id: regId,
      expiresAt: { $gt: new Date() },
    });
    if (!pending) return null;
    if (consentTicked && !pending.consent) {
      pending.consent = true;
      pending.consentAt = new Date();
      await pending.save();
    }
    return pending;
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
      if (
        (decoded.purpose !== "register" && decoded.purpose !== "github_self_register") ||
        !decoded.githubId
      ) {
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

      const loginHandle = decoded.login || decoded.githubUsername;
      return {
        verified: true,
        alreadyLinked: false,
        token: githubRegToken,
        github: {
          id: String(decoded.githubId),
          githubId: String(decoded.githubId),
          login: loginHandle,
          username: loginHandle,
          name: decoded.name || decoded.displayName || loginHandle,
          displayName: decoded.displayName || decoded.name || loginHandle,
          avatarUrl: decoded.avatarUrl,
          profileUrl: decoded.profileUrl,
          verifiedEmail: decoded.verifiedEmail || decoded.email || "",
          publicRepos: decoded.publicRepos || 0,
          followers: decoded.followers || 0,
          createdAt: decoded.createdAt || null,
          bio: decoded.bio || "",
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
      if (
        (ghSession.purpose !== "register" && ghSession.purpose !== "github_self_register") ||
        !ghSession.githubId
      ) {
        throw new Error("Invalid verification token purpose");
      }
    } catch {
      throw makeAuthError(
        400,
        "Your GitHub verification token is invalid or expired. Please click Verify on GitHub again.",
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
    const githubUsername = String(ghSession.login || ghSession.githubUsername || "").toLowerCase();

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
      githubCreatedAt: ghSession.createdAt ? new Date(ghSession.createdAt) : null,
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
