import { Router } from "express";
import * as authController from "./auth.controller.js";
import { authMiddleware } from "../../middleware/auth.middleware.js";
import { authRateLimiter, staffLoginRateLimiter } from "../../middleware/rateLimit.middleware.js";

const router = Router();

// 0. Public registration configuration (allowed domains, batches, departments)
router.get("/config", authController.getPublicConfig);

// 1. GitHub OAuth initiation & callback (for login and self-registration verification)
router.get("/github/start", authRateLimiter, authController.githubStart);
router.get("/github", authRateLimiter, authController.githubStart);
router.get("/github/callback", authRateLimiter, authController.githubCallback);
router.get("/register/github-status", authController.getGithubRegisterStatus);
router.delete("/register/github-session", authController.clearGithubRegisterSession);

// 2. Unified & Staff Authentication
router.post(
  "/staff/login",
  staffLoginRateLimiter,
  authController.staffLogin
);

router.post(
  "/login",
  authRateLimiter,
  authController.login
);

// 3. Student Self-Registration (Server-driven PendingRegistration + OAuth GitHub verification)
router.post("/register/start", authRateLimiter, authController.startRegistration);
router.get("/register/status", authController.getRegistrationStatus);
router.post("/register", authRateLimiter, authController.registerStudent);

// 4. Token refresh, password reset & session management
router.post("/refresh", authRateLimiter, authController.refreshToken);
router.post("/forgot-password", authRateLimiter, authController.forgotPassword);
router.post("/reset-password", authRateLimiter, authController.resetPassword);
router.post("/change-password", authMiddleware, authController.changePassword);
router.get("/me", authMiddleware, authController.getMe);
router.post("/logout", authController.logout);
router.post("/logout-all", authMiddleware, authController.logoutEverywhere);
router.post("/disconnect", authMiddleware, authController.disconnect);

export default router;
