import { authService } from "./auth.service.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { env } from "../../config/env.js";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function resolveRequestOrigin(req) {
  if (process.env.VERCEL && req.get("host")) {
    const proto = req.get("x-forwarded-proto") || req.protocol || "https";
    return `${proto}://${req.get("host")}`;
  }
  return env.CLIENT_URL.replace(/:\d+$/, ":5000");
}

function resolveClientOrigin(req) {
  if (process.env.VERCEL && req.get("host")) {
    const proto = req.get("x-forwarded-proto") || req.protocol || "https";
    return `${proto}://${req.get("host")}`;
  }
  return env.CLIENT_URL.replace(/\/+$/, "");
}

/**
 * Initiates the GitHub user-to-server OAuth flow with signed state and PKCE
 * GET /api/auth/github?mode=login|register
 */
export const githubAuth = asyncHandler(async (req, res) => {
  const mode = req.query.mode === "register" ? "register" : "login";
  const clientBase = resolveClientOrigin(req);

  if (
    !env.GITHUB_CLIENT_ID ||
    !env.GITHUB_CLIENT_SECRET ||
    env.GITHUB_CLIENT_ID.startsWith("placeholder_") ||
    env.GITHUB_CLIENT_SECRET.startsWith("placeholder_")
  ) {
    return res.redirect(
      mode === "register"
        ? `${clientBase}/register?step=2&oauthError=github_oauth_unconfigured`
        : `${clientBase}/login?error=github_oauth_unconfigured`
    );
  }

  const { url, state, codeVerifier } = authService.getGithubAuthorizeUrl({
    mode,
    callbackOrigin: resolveRequestOrigin(req),
  });

  // Store state and PKCE code_verifier in short-lived httpOnly cookies
  res.cookie("github_oauth_state", state, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    maxAge: 10 * 60 * 1000, // 10 minutes
  });

  res.cookie("github_code_verifier", codeVerifier, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    maxAge: 10 * 60 * 1000,
  });

  return res.redirect(url);
});

/**
 * Handles the redirect callback from GitHub OAuth for registration verification or login
 * GET /api/auth/github/callback
 */
export const githubCallback = asyncHandler(async (req, res) => {
  const { code, state, error: oauthError } = req.query;
  const cookieState = req.cookies?.github_oauth_state;
  const cookieVerifier = req.cookies?.github_code_verifier;
  const clientBase = resolveClientOrigin(req);

  // Detect whether OAuth started from registration flow so errors stay on Step 2
  let isRegisterMode = false;
  try {
    const rawState = String(state || cookieState || "");
    const payloadB64 = rawState.split(".")[0];
    if (payloadB64) {
      const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
      isRegisterMode = parsed?.m === "register";
    }
  } catch (_) {}

  // Clear CSRF state and verifier cookies
  res.clearCookie("github_oauth_state");
  res.clearCookie("github_code_verifier");

  if (oauthError || !code) {
    return res.redirect(
      isRegisterMode
        ? `${clientBase}/register?step=2&oauthError=oauth_denied`
        : `${clientBase}/login?error=oauth_denied`
    );
  }

  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  let result;
  try {
    result = await authService.handleGithubCallback(
      code,
      state,
      cookieState,
      cookieVerifier,
      reqMeta
    );
  } catch (err) {
    return res.redirect(
      isRegisterMode
        ? `${clientBase}/register?step=2&oauthError=oauth_failed`
        : `${clientBase}/login?error=oauth_failed`
    );
  }

  if (result.redirectError) {
    return res.redirect(`${clientBase}/login?error=${result.redirectError}`);
  }

  if (result.githubRegToken) {
    res.cookie("github_reg_session", result.githubRegToken, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: "lax",
      maxAge: 30 * 60 * 1000, // 30 minutes
    });
  }

  if (result.redirectUrl && !result.token) {
    return res.redirect(`${clientBase}${result.redirectUrl}`);
  }

  // Issue 15-minute access token cookie
  res.cookie("token", result.token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    maxAge: FIFTEEN_MINUTES_MS,
  });

  // Issue 7-day refresh session cookie
  res.cookie("refreshToken", result.refreshToken, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    maxAge: SEVEN_DAYS_MS,
  });

  // Redirect to student home dashboard
  return res.redirect(`${clientBase}${result.redirectUrl || "/student/home"}`);
});

/**
 * Staff login for Admin / Faculty
 * POST /api/auth/staff/login
 */
export const staffLogin = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const username = req.body?.username || req.body?.email;
  const password = req.body?.password;

  const result = await authService.loginStaff({ username, password }, reqMeta);

  // Issue 15-minute access token cookie
  res.cookie("token", result.token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    maxAge: 15 * 60 * 1000,
  });

  // Issue 7-day refresh session cookie
  res.cookie("refreshToken", result.refreshToken, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  return new ApiResponse(200, "Authentication successful", result).send(res);
});

function setSessionCookies(res, token, refreshToken) {
  if (token) {
    res.cookie("token", token, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: "lax",
      maxAge: FIFTEEN_MINUTES_MS,
    });
  }

  if (refreshToken) {
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: "lax",
      maxAge: SEVEN_DAYS_MS,
    });
  }
}

function sendAuthError(res, err) {
  const statusCode = err?.statusCode || 500;
  return res.status(statusCode).json({
    success: false,
    ...(err?.code ? { code: err.code } : {}),
    message: err?.message || "Authentication failed.",
    ...(err?.fieldErrors ? { errors: err.fieldErrors } : {}),
  });
}

/**
 * Public auth configuration for registration form (allowed email domains, departments, batches)
 * GET /api/auth/config
 */
export const getPublicConfig = asyncHandler(async (req, res) => {
  const config = await authService.getPublicAuthConfig();
  return new ApiResponse(200, "Auth configuration retrieved", config).send(res);
});

/**
 * Inspects verified GitHub OAuth registration session cookie
 * GET /api/auth/register/github-status
 */
export const getGithubRegisterStatus = asyncHandler(async (req, res) => {
  const status = await authService.getGithubRegisterStatus(req.cookies?.github_reg_session);
  return new ApiResponse(200, "GitHub verification status retrieved", status).send(res);
});

/**
 * Clears GitHub OAuth registration session cookie so user can pick another GitHub account
 * DELETE /api/auth/register/github-session
 */
export const clearGithubRegisterSession = asyncHandler(async (req, res) => {
  res.clearCookie("github_reg_session");
  return new ApiResponse(200, "GitHub verification session cleared", null).send(res);
});

/**
 * Self-registration endpoint (validates OAuth GitHub verification + college fields)
 * POST /api/auth/register
 */
export const registerStudent = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  try {
    const githubRegToken = req.cookies?.github_reg_session || null;
    const result = await authService.registerSelfServiceStudent(req.body, githubRegToken, reqMeta);
    res.clearCookie("github_reg_session");

    if (result.token && result.refreshToken) {
      setSessionCookies(res, result.token, result.refreshToken);
    }

    return res.status(201).json({
      success: true,
      message: result.pendingApproval
        ? "Account created and awaiting administrator approval."
        : "Account created successfully. Initial GitHub sync started.",
      pendingApproval: result.pendingApproval,
      redirectTo: result.redirectTo,
      syncDispatched: result.syncDispatched,
      student: result.student,
      user: result.student,
      data: {
        student: result.student,
        user: result.student,
        pendingApproval: result.pendingApproval,
        redirectTo: result.redirectTo,
        syncDispatched: result.syncDispatched,
        ...(result.token ? { token: result.token } : {}),
      },
    });
  } catch (err) {
    return sendAuthError(res, err);
  }
});

/**
 * Unified server-validated login (resolves admin/faculty/coordinator vs student from DB)
 * POST /api/auth/login
 */
export const login = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  try {
    const result = await authService.loginUnified(req.body, reqMeta);
    setSessionCookies(res, result.token, result.refreshToken);
    return res.status(200).json({
      success: true,
      message: "Authentication successful",
      role: result.role,
      redirectTo: result.redirectTo,
      portalMismatch: Boolean(result.portalMismatch),
      user: result.user,
      ...(result.student ? { student: result.student } : {}),
      data: {
        role: result.role,
        redirectTo: result.redirectTo,
        portalMismatch: Boolean(result.portalMismatch),
        user: result.user,
        ...(result.student ? { student: result.student } : {}),
        token: result.token,
      },
    });
  } catch (err) {
    return sendAuthError(res, err);
  }
});

/**
 * Refresh short-lived access token
 * POST /api/auth/refresh
 */
export const refreshToken = asyncHandler(async (req, res) => {
  try {
    const result = await authService.refreshSession(req.cookies?.refreshToken);
    res.cookie("token", result.accessToken, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: "lax",
      maxAge: FIFTEEN_MINUTES_MS,
    });
    return new ApiResponse(200, "Session refreshed", {
      role: result.role,
      token: result.accessToken,
    }).send(res);
  } catch (err) {
    return sendAuthError(res, err);
  }
});

/**
 * Forgot password endpoint
 * POST /api/auth/forgot-password
 */
export const forgotPassword = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  try {
    const result = await authService.forgotPassword(
      req.body?.identifier || req.body?.email || req.body?.rollNo || "",
      reqMeta
    );
    return new ApiResponse(200, result.message, result).send(res);
  } catch (err) {
    return sendAuthError(res, err);
  }
});

/**
 * Reset password endpoint
 * POST /api/auth/reset-password
 */
export const resetPassword = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  try {
    const result = await authService.resetPassword(req.body, reqMeta);
    return new ApiResponse(200, result.message, null).send(res);
  } catch (err) {
    return sendAuthError(res, err);
  }
});

/**
 * Change password endpoint for authenticated Student or Staff
 * POST /api/auth/change-password
 */
export const changePassword = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const result = await authService.changePassword(
    req.user._id,
    req.body,
    reqMeta,
    req.userType
  );
  res.clearCookie("token");
  res.clearCookie("refreshToken");
  return new ApiResponse(200, result.message, null).send(res);
});

/**
 * Invalidate all active sessions across every device
 * POST /api/auth/logout-all
 */
export const logoutEverywhere = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const result = await authService.logoutEverywhere(req.user, reqMeta);
  res.clearCookie("token");
  res.clearCookie("accessToken");
  res.clearCookie("refreshToken");
  res.clearCookie("github_oauth_state");
  res.clearCookie("github_code_verifier");
  return new ApiResponse(200, result.message, null).send(res);
});

/**
 * Returns authenticated staff or student profile
 * GET /api/auth/me
 */
export const getMe = asyncHandler(async (req, res) => {
  if (
    !req.user ||
    req.user.status === "suspended" ||
    req.user.status === "inactive" ||
    req.user.isActive === false
  ) {
    return res.status(401).json({
      success: false,
      message: "Authentication required or account is not active.",
    });
  }

  const user = await authService.getCurrentUser(req.user);

  const formattedUser = {
    id: user._id ? user._id.toString() : String(user.id || ""),
    name: user.name,
    username:
      user.username ||
      user.githubUsername ||
      (user.email ? user.email.split("@")[0] : "user"),
    avatar: user.avatar || user.avatarUrl || user.githubAccount?.avatarUrl || "",
    year: user.year || (user.batch ? parseInt(user.batch.split("-")[0], 10) - 2022 : 0) || 0,
    section: user.section || user.department || "General",
    role: user.role || "student",
    activityDays: user.activityDays || 0,
    projects: user.projects || 0,
    skills: user.skills || [],
    lastSync: user.githubAccount?.lastSyncedAt
      ? new Date(user.githubAccount.lastSyncedAt).toISOString()
      : user.lastSyncedAt
      ? new Date(user.lastSyncedAt).toISOString()
      : new Date().toISOString(),
    syncStatus: user.syncStatus || "pending",
    status: user.status || "active",
    rollNo: user.rollNumber || user.rollNo || "",
    githubUsername: user.githubUsername || "",
    githubVerified: Boolean(user.githubVerified),
    githubVerifiedAt: user.githubVerifiedAt || null,
    githubFollowers: user.githubFollowers || 0,
    showOnLeaderboard: user.showOnLeaderboard !== false,
    weeklyGoal: user.weeklyGoal || 10,
    onboardingCompleted: Boolean(user.onboardingCompleted),
    email: user.email,
    department: user.department || "CSE",
    batch: user.batch || "2024-2028",
    mustChangePassword: Boolean(user.mustChangePassword),
    githubAccount: user.githubAccount,
  };

  return res.status(200).json({
    success: true,
    message: "User profile retrieved successfully",
    data: user,
    user: formattedUser,
    ...(formattedUser.role === "student"
      ? {
          student: {
            id: formattedUser.id,
            name: formattedUser.name,
            rollNo: user.rollNumber || user.rollNo || "",
            email: user.universityEmail || user.email || "",
          },
        }
      : {}),
    demo: false,
  });
});

/**
 * Clears cookies and ends session
 * POST /api/auth/logout
 */
export const logout = asyncHandler(async (req, res) => {
  res.clearCookie("token");
  res.clearCookie("accessToken");
  res.clearCookie("refreshToken");
  res.clearCookie("github_oauth_state");
  res.clearCookie("github_code_verifier");

  return new ApiResponse(200, "Logged out successfully", null).send(res);
});

/**
 * Revokes GitHub token and deletes linked GitHub telemetry
 * POST /api/auth/disconnect
 */
export const disconnect = asyncHandler(async (req, res) => {
  const result = await authService.disconnectGithub(req.user._id);
  return new ApiResponse(200, result.message, null).send(res);
});
