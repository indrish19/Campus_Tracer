import crypto from "crypto";
import jwt from "jsonwebtoken";
import { authService, decodeOAuthStateHint } from "./auth.service.js";
import { Student } from "../../models/Student.js";
import { Staff } from "../../models/Staff.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { env } from "../../config/env.js";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function resolveRequestOrigin(req) {
  const host = req.get("x-forwarded-host") || req.get("host");
  if (process.env.VERCEL && host) {
    const proto = req.get("x-forwarded-proto") || req.protocol || "https";
    return `${proto}://${host}`;
  }
  return env.CLIENT_URL.replace(/:\d+$/, ":5000");
}

function resolveClientOrigin(req) {
  const host = req.get("x-forwarded-host") || req.get("host");
  if (process.env.VERCEL && host) {
    const proto = req.get("x-forwarded-proto") || req.protocol || "https";
    return `${proto}://${host}`;
  }
  return (env.FRONTEND_ORIGIN || env.CLIENT_URL).replace(/\/+$/, "");
}

function resolveCookieOptions(req, maxAge) {
  const reqHost = String(req.get("x-forwarded-host") || req.get("host") || "").toLowerCase();
  let frontHost = "";
  try {
    frontHost = new URL(env.FRONTEND_ORIGIN || env.CLIENT_URL).host.toLowerCase();
  } catch {}
  const isCrossDomain = Boolean(env.isProduction && frontHost && reqHost && frontHost !== reqHost);
  return {
    httpOnly: true,
    secure: env.isProduction || isCrossDomain,
    sameSite: isCrossDomain ? "none" : "lax",
    maxAge,
  };
}

function safeJsonForInlineScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function sendOAuthPopupHtml(res, { payload, frontendOrigin, fallbackRedirectUrl, title, message, isError = false }) {
  const nonce = crypto.randomBytes(16).toString("base64");
  const safePayload = safeJsonForInlineScript(payload);
  const safeOrigin = safeJsonForInlineScript(frontendOrigin);
  const safeFallback = safeJsonForInlineScript(fallbackRedirectUrl);
  const safeHref = String(fallbackRedirectUrl || "/register").replace(/"/g, "&quot;");

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Cross-Origin-Opener-Policy", "unsafe-none");
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'`
  );

  return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${String(title || "GitHub Verification")}</title>
  <style nonce="${nonce}">
    body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; background:#09090b; color:#f4f4f5; font-family:system-ui,-apple-system,sans-serif; padding:24px; }
    .card { max-width:420px; width:100%; border:1px solid ${isError ? "rgba(244,63,94,0.4)" : "rgba(52,211,153,0.4)"}; border-radius:14px; background:#141418; padding:24px; text-align:center; }
    h1 { font-size:18px; margin:0 0 8px; }
    p { font-size:14px; color:#a1a1aa; margin:0 0 18px; line-height:1.5; }
    a { display:inline-block; padding:10px 18px; border-radius:8px; background:#c8102e; color:#fff; text-decoration:none; font-weight:600; font-size:13px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${String(title || "GitHub Verification")}</h1>
    <p>${String(message || "Completing verification...")}</p>
    <a href="${safeHref}">Return to Campus Tracer</a>
  </div>
  <script nonce="${nonce}">
    (function () {
      var data = ${safePayload};
      var targetOrigin = ${safeOrigin};
      var fallbackUrl = ${safeFallback};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(data, targetOrigin);
          window.close();
          setTimeout(function () {
            if (!window.closed) window.close();
          }, 250);
          return;
        }
      } catch (_) {}
      window.location.replace(fallbackUrl);
    })();
  </script>
</body>
</html>`);
}

/**
 * Initiates the GitHub user-to-server OAuth flow with single-use state and PKCE
 * GET /api/auth/github/start?intent=register|login&consent=1&delivery=popup|redirect
 */
export const githubStart = asyncHandler(async (req, res) => {
  const intent = req.query.intent === "register" || req.query.mode === "register" ? "register" : "login";
  const delivery = req.query.delivery === "redirect" ? "redirect" : "popup";
  const typedUsername = String(req.query.username || "");
  const consentTicked = req.query.consent === "1" || req.query.consent === "true";
  const clientBase = resolveClientOrigin(req);

  if (
    !env.GITHUB_CLIENT_ID ||
    !env.GITHUB_CLIENT_SECRET ||
    env.GITHUB_CLIENT_ID.startsWith("placeholder_") ||
    env.GITHUB_CLIENT_SECRET.startsWith("placeholder_")
  ) {
    const fallbackUrl =
      intent === "register"
        ? `${clientBase}/register?step=github&error=OAUTH_UNCONFIGURED`
        : `${clientBase}/login?error=OAUTH_UNCONFIGURED`;

    if (delivery === "popup") {
      return sendOAuthPopupHtml(res, {
        payload: {
          type: "REG_ERROR",
          code: "OAUTH_UNCONFIGURED",
          message:
            "GitHub OAuth App credentials are not configured yet on this server. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET and try again.",
        },
        frontendOrigin: clientBase,
        fallbackRedirectUrl: fallbackUrl,
        title: "GitHub OAuth Not Configured",
        message: "GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET are not configured yet.",
        isError: true,
      });
    }
    return res.redirect(fallbackUrl);
  }

  let registrationId = "";
  let consentGiven = consentTicked;
  if (intent === "register") {
    const pending = await authService.verifyPendingRegistrationCookie(
      req.cookies?.reg_id,
      consentTicked
    );
    if (!pending) {
      res.clearCookie("reg_id");
      const expiredUrl = `${clientBase}/register?error=SESSION_EXPIRED`;
      if (delivery === "popup") {
        return sendOAuthPopupHtml(res, {
          payload: {
            type: "REG_ERROR",
            code: "SESSION_EXPIRED",
            message: "Your registration session expired. Please start again.",
          },
          frontendOrigin: clientBase,
          fallbackRedirectUrl: expiredUrl,
          title: "Registration Session Expired",
          message: "Your 30-minute registration session expired. Click Return to start again.",
          isError: true,
        });
      }
      return res.redirect(expiredUrl);
    }
    registrationId = pending._id.toString();
    consentGiven = Boolean(pending.consent || consentTicked);
  }

  const { url, state, codeVerifier } = await authService.getGithubAuthorizeUrl({
    intent,
    mode: intent,
    registrationId,
    consentGiven,
    username: typedUsername,
    delivery,
    callbackOrigin: resolveRequestOrigin(req),
    clientOrigin: clientBase,
  });

  // Store state and PKCE code_verifier in short-lived httpOnly cookies as defense in depth
  const cookieOpts = resolveCookieOptions(req, 10 * 60 * 1000);
  res.cookie("github_oauth_state", state, cookieOpts);
  res.cookie("github_code_verifier", codeVerifier, cookieOpts);

  return res.redirect(url);
});

// Keep backwards-compatible export name
export const githubAuth = githubStart;

/**
 * Handles the redirect callback from GitHub OAuth for registration verification or login
 * GET /api/auth/github/callback
 */
export const githubCallback = asyncHandler(async (req, res) => {
  const { code, state, error: oauthError, error_description: oauthErrorDesc } = req.query;
  const cookieState = req.cookies?.github_oauth_state;
  const cookieVerifier = req.cookies?.github_code_verifier;
  const fallbackClientBase = resolveClientOrigin(req);
  const stateHint = decodeOAuthStateHint(state || cookieState);
  const isRegisterIntent = stateHint.intent === "register";
  const deliveryHint = stateHint.delivery;

  // Clear CSRF state and verifier cookies
  res.clearCookie("github_oauth_state");
  res.clearCookie("github_code_verifier");

  const deliverError = (errCode, errMessage, deliveryMode = deliveryHint, targetClient = fallbackClientBase) => {
    const queryCode = encodeURIComponent(errCode || "OAUTH_FAILED");
    const redirectTarget =
      errCode === "CREATE_ACCOUNT_FIRST"
        ? `${targetClient}/register?error=CREATE_ACCOUNT_FIRST`
        : errCode === "SESSION_EXPIRED"
        ? `${targetClient}/register?error=SESSION_EXPIRED`
        : isRegisterIntent
        ? `${targetClient}/register?step=github&error=${queryCode}`
        : `${targetClient}/login?error=${queryCode}`;

    if (deliveryMode === "popup") {
      return sendOAuthPopupHtml(res, {
        payload: {
          type: isRegisterIntent ? "REG_ERROR" : "GITHUB_OAUTH_ERROR",
          code: errCode,
          message: errMessage,
        },
        frontendOrigin: targetClient,
        fallbackRedirectUrl: redirectTarget,
        title: "GitHub Verification Failed",
        message: errMessage,
        isError: true,
      });
    }
    return res.redirect(redirectTarget);
  };

  if (oauthError || !code) {
    const denied = String(oauthError || "") === "access_denied";
    return deliverError(
      denied ? "ACCESS_DENIED" : "OAUTH_FAILED",
      denied
        ? "You denied access on GitHub."
        : String(oauthErrorDesc || "GitHub authorization was cancelled or incomplete.")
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
    return deliverError(
      err?.code || "OAUTH_FAILED",
      err?.message || "GitHub verification failed. Please try again."
    );
  }

  const targetClient = (result.clientOrigin || fallbackClientBase).replace(/\/+$/, "");
  const deliveryMode = result.delivery || deliveryHint;

  if (result.redirectError) {
    const errMsg =
      result.redirectError === "CREATE_ACCOUNT_FIRST"
        ? "Create your account first before signing in with GitHub."
        : result.redirectError === "suspended"
        ? "Your student account is suspended. Contact your administrator."
        : "GitHub sign-in failed. Please try again.";
    return deliverError(result.redirectError.toUpperCase(), errMsg, deliveryMode, targetClient);
  }

  // Server-driven registration finalized Student + deleted PendingRegistration
  if (result.mode === "registered") {
    if (result.clearRegId) {
      res.clearCookie("reg_id");
      res.clearCookie("github_reg_session");
    }

    if (result.token && result.refreshToken) {
      res.cookie("token", result.token, resolveCookieOptions(req, FIFTEEN_MINUTES_MS));
      res.cookie("refreshToken", result.refreshToken, resolveCookieOptions(req, SEVEN_DAYS_MS));
    }

    const doneRedirect = `${targetClient}${result.redirectUrl || "/student/home?welcome=1"}`;
    if (deliveryMode === "popup") {
      return sendOAuthPopupHtml(res, {
        payload: {
          type: "REGISTERED",
          pendingApproval: Boolean(result.pendingApproval),
          redirectTo: result.redirectUrl || "/student/home?welcome=1",
          student: {
            id: result.student?._id?.toString(),
            name: result.student?.fullName || result.profile?.name,
            username: result.profile?.login || result.student?.githubUsername,
            avatarUrl: result.profile?.avatarUrl || result.student?.avatarUrl || "",
            status: result.student?.status || "active",
          },
        },
        frontendOrigin: targetClient,
        fallbackRedirectUrl: doneRedirect,
        title: "All set! GitHub Verified",
        message: "Account created and initial GitHub sync started.",
      });
    }
    return res.redirect(doneRedirect);
  }

  if (result.githubVerificationToken || result.githubRegToken) {
    const token = result.githubVerificationToken || result.githubRegToken;
    res.cookie("github_reg_session", token, resolveCookieOptions(req, 15 * 60 * 1000));

    const fallbackUrl = `${targetClient}/register?step=github&verified=1`;
    if (deliveryMode === "popup") {
      return sendOAuthPopupHtml(res, {
        payload: {
          type: "GITHUB_VERIFIED",
          token,
          profile: result.profile,
          intent: result.mode === "register_prefill" ? "login_unlinked" : "register",
          redirectTo: "/register?step=github&verified=1",
        },
        frontendOrigin: targetClient,
        fallbackRedirectUrl: fallbackUrl,
        title: "GitHub Account Verified",
        message: "Verification complete. Returning to Campus Tracer registration...",
      });
    }
    return res.redirect(fallbackUrl);
  }

  if (result.redirectUrl && !result.token) {
    const targetUrl = `${targetClient}${result.redirectUrl}`;
    if (deliveryMode === "popup") {
      return sendOAuthPopupHtml(res, {
        payload: {
          type: "GITHUB_LOGIN_SUCCESS",
          redirectTo: result.redirectUrl,
        },
        frontendOrigin: targetClient,
        fallbackRedirectUrl: targetUrl,
        title: "Account Update",
        message: "Returning to Campus Tracer...",
      });
    }
    return res.redirect(targetUrl);
  }

  // Issue 15-minute access token cookie & 7-day refresh session cookie for linked login
  res.cookie("token", result.token, resolveCookieOptions(req, FIFTEEN_MINUTES_MS));
  res.cookie("refreshToken", result.refreshToken, resolveCookieOptions(req, SEVEN_DAYS_MS));

  const loginRedirect = `${targetClient}${result.redirectUrl || "/student/home"}`;
  if (deliveryMode === "popup") {
    return sendOAuthPopupHtml(res, {
      payload: {
        type: "GITHUB_LOGIN_SUCCESS",
        role: "student",
        redirectTo: result.redirectUrl || "/student/home",
      },
      frontendOrigin: targetClient,
      fallbackRedirectUrl: loginRedirect,
      title: "Signed in with GitHub",
      message: "Redirecting to your student workspace...",
    });
  }
  return res.redirect(loginRedirect);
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
    ...(err?.errorsList
      ? { errors: err.errorsList, ...(err?.fieldErrors ? { fieldErrors: err.fieldErrors } : {}) }
      : err?.fieldErrors
      ? { errors: err.fieldErrors }
      : {}),
  });
}

/**
 * Step 1 Server-Driven Registration: validates, hashes password, creates 30m PendingRegistration, sets signed reg_id cookie
 * POST /api/auth/register/start
 */
export const startRegistration = asyncHandler(async (req, res) => {
  try {
    const result = await authService.startPendingRegistration(req.body);
    res.cookie("reg_id", result.signedRegId, resolveCookieOptions(req, 30 * 60 * 1000));
    return res.status(200).json({
      success: true,
      registrationId: result.registrationId,
      expiresAt: result.expiresAt,
      registration: result.registration,
      data: {
        registrationId: result.registrationId,
        expiresAt: result.expiresAt,
        registration: result.registration,
      },
    });
  } catch (err) {
    return sendAuthError(res, err);
  }
});

/**
 * Returns refresh-safe registration state ('none' | 'pending' | 'registered') from server cookies
 * GET /api/auth/register/status
 */
export const getRegistrationStatus = asyncHandler(async (req, res) => {
  try {
    const token =
      req.cookies?.token ||
      (req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.split(" ")[1]
        : null);
    if (token) {
      const decoded = jwt.verify(token, env.JWT_SECRET);
      if (decoded?.id) {
        const isStaff = decoded.type === "staff" || (decoded.role && decoded.role !== "student");
        const account = isStaff
          ? await Staff.findById(decoded.id).select("_id role isActive tokenVersion").lean()
          : await Student.findOne({ _id: decoded.id, deletedAt: null }).select("_id role status isActive tokenVersion").lean();
        if (
          account &&
          account.isActive !== false &&
          (account.tokenVersion || 0) === (decoded.tokenVersion || 0)
        ) {
          const role = account.role || "student";
          const redirectTo =
            role === "student"
              ? account.status === "pending"
                ? "/pending-approval"
                : "/student/home"
              : "/admin/dashboard";
          return res.status(200).json({
            success: true,
            state: "registered",
            role,
            redirectTo,
            data: { state: "registered", role, redirectTo },
          });
        }
      }
    }
  } catch {
    // Unauthenticated or expired session token falls through cleanly to reg_id check
  }

  const status = await authService.getRegistrationStatus(req.cookies?.reg_id);
  if (status.clearCookie) {
    res.clearCookie("reg_id");
  }
  return res.status(200).json({
    success: true,
    state: status.state,
    ...(status.registration ? { registration: status.registration } : {}),
    data: {
      state: status.state,
      ...(status.registration ? { registration: status.registration } : {}),
    },
  });
});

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
    const githubRegToken =
      req.body?.githubVerificationToken ||
      req.cookies?.github_reg_session ||
      null;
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
