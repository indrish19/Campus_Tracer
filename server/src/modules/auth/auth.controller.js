import { authService } from "./auth.service.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { env } from "../../config/env.js";

/**
 * Initiates the GitHub user-to-server OAuth flow with state and PKCE
 * GET /api/auth/github
 */
export const githubAuth = asyncHandler(async (req, res) => {
  const { url, state, codeVerifier } = authService.getGithubAuthorizeUrl();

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
 * Handles the redirect callback from GitHub OAuth for Student account claiming
 * GET /api/auth/github/callback
 */
export const githubCallback = asyncHandler(async (req, res) => {
  const { code, state, error: oauthError } = req.query;
  const cookieState = req.cookies?.github_oauth_state;
  const cookieVerifier = req.cookies?.github_code_verifier;

  // Clear CSRF state and verifier cookies
  res.clearCookie("github_oauth_state");
  res.clearCookie("github_code_verifier");

  if (oauthError || !code) {
    return res.redirect(`${env.CLIENT_URL}/login?error=oauth_denied`);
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
    return res.redirect(`${env.CLIENT_URL}/login?error=oauth_failed`);
  }

  if (result.redirectError) {
    return res.redirect(`${env.CLIENT_URL}/login?error=${result.redirectError}`);
  }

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

  // Redirect to student dashboard
  return res.redirect(`${env.CLIENT_URL}/student`);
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

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function setSessionCookies(res, token, refreshToken) {
  res.cookie("token", token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    maxAge: SEVEN_DAYS_MS,
  });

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
 * Student account claim registration (enrolled student sets password)
 * POST /api/auth/register
 */
export const registerStudent = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  try {
    const result = await authService.registerStudentAccount(req.body, reqMeta);
    setSessionCookies(res, result.token, result.refreshToken);
    return res.status(201).json({
      success: true,
      message: "Account registered successfully.",
      student: result.student,
      data: {
        student: result.student,
        token: result.token,
      },
    });
  } catch (err) {
    return sendAuthError(res, err);
  }
});

/**
 * Student login with roll number or college email + password
 * POST /api/auth/login
 */
export const login = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  try {
    const result = await authService.loginStudent(req.body, reqMeta);
    setSessionCookies(res, result.token, result.refreshToken);
    return res.status(200).json({
      success: true,
      message: "Authentication successful",
      student: result.student,
      data: {
        student: result.student,
        token: result.token,
      },
    });
  } catch (err) {
    return sendAuthError(res, err);
  }
});

/**
 * Change password endpoint for authenticated users
 * POST /api/auth/change-password
 */
export const changePassword = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const result = await authService.changePassword(
    req.user._id,
    req.body,
    reqMeta
  );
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
      : new Date().toISOString(),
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
