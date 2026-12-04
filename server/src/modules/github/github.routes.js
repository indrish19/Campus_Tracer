import { Router } from "express";
import * as githubController from "./github.controller.js";
import { authMiddleware } from "../../middleware/auth.middleware.js";
import { authorizeRoles } from "../../middleware/role.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { authRateLimiter } from "../../middleware/rateLimit.middleware.js";

const router = Router();

// Public rate-limited handle availability & GitHub existence check for student registration
router.get("/check", authRateLimiter, githubController.checkHandle);

// Protect remaining GitHub account endpoints with authentication
router.use(authMiddleware);

// GET /api/github/rate-limit - Live or cached GitHub API rate limit
router.get("/rate-limit", githubController.getRateLimit);

// GET /api/github/verify/:username - Server proxy for GitHub verification (Admin only)
router.get(
  "/verify/:username",
  authorizeRoles("admin"),
  githubController.verifyUsername
);

// GET /api/github/connect - Get OAuth authorization URL
router.get("/connect", githubController.getConnectUrl);

// POST /api/github/callback - Exchange OAuth code and link account
router.post(
  "/callback",
  validate({ code: { required: true, type: "string" } }),
  githubController.oauthCallback
);

// POST /api/github/link - Direct linking endpoint
router.post("/link", githubController.linkAccount);

// GET /api/github/account - Get current user's linked GitHub account details
router.get("/account", githubController.getAccount);

// GET /api/github/sync-status - Get current synchronization status
router.get("/sync-status", githubController.getSyncStatus);
router.get("/sync-status/:studentId", githubController.getSyncStatus);

// POST /api/github/sync - Trigger on-demand synchronization
router.post("/sync", githubController.triggerSync);

// DELETE /api/github/disconnect - Unlink GitHub account from student profile
router.delete("/disconnect", githubController.disconnectAccount);

export default router;
