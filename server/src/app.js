import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import { env } from "./config/env.js";
import { ensureServerlessDb } from "./config/serverlessDb.js";
import { ApiResponse } from "./utils/ApiResponse.js";
import { ApiError } from "./utils/ApiError.js";
import { asyncHandler } from "./utils/asyncHandler.js";
import { errorMiddleware } from "./middleware/error.middleware.js";
import { authMiddleware } from "./middleware/auth.middleware.js";
import { apiRateLimiter } from "./middleware/rateLimit.middleware.js";
import * as syncController from "./modules/sync/sync.controller.js";
import * as authController from "./modules/auth/auth.controller.js";
import authRoutes from "./modules/auth/auth.routes.js";
import studentRoutes from "./modules/students/students.routes.js";
import githubRoutes from "./modules/github/github.routes.js";
import * as githubController from "./modules/github/github.controller.js";
import repositoryRoutes from "./modules/repositories/repositories.routes.js";
import commitRoutes from "./modules/commits/commits.routes.js";
import webhookRoutes from "./modules/webhooks/webhooks.routes.js";
import analyticsRoutes from "./modules/analytics/analytics.routes.js";
import * as analyticsController from "./modules/analytics/analytics.controller.js";
import projectRoutes from "./modules/projects/projects.routes.js";
import milestoneRoutes from "./modules/milestones/milestones.routes.js";
import notificationRoutes from "./modules/notifications/notifications.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import * as adminController from "./modules/admin/admin.controller.js";
import { analyticsService } from "./modules/analytics/analytics.service.js";
import { studentsService } from "./modules/students/students.service.js";
import { Student } from "./models/Student.js";
import { Commit } from "./models/Commit.js";
import reportRoutes from "./modules/reports/reports.routes.js";
import technologyRoutes from "./modules/technologies/technologies.routes.js";
import syncRoutes from "./modules/sync/sync.routes.js";
import searchRoutes from "./modules/search/search.routes.js";
import exportRoutes from "./modules/export/export.routes.js";
import pullRequestRoutes from "./modules/pullRequests/pullRequests.routes.js";
import issueRoutes from "./modules/issues/issues.routes.js";
import contributorsRoutes from "./modules/contributors/contributors.routes.js";
import rankingsRoutes from "./modules/rankings/rankings.routes.js";
import activityRoutes from "./modules/activity/activity.routes.js";

const app = express();

// Trust first reverse proxy hop and ensure cached MongoDB connection on Vercel serverless
app.set("trust proxy", 1);
if (process.env.VERCEL) {
  app.use(async (req, res, next) => {
    try {
      await ensureServerlessDb();
      next();
    } catch (err) {
      next(err);
    }
  });
}

// Security headers (allow OAuth popups to keep window.opener communication across navigations)
app.use(
  helmet({
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  })
);

// Cookie parser for JWT and session cookies
app.use(cookieParser());

// CORS configuration with exact FRONTEND_ORIGIN, dynamic same-host matching, and Vercel preview support
app.use(
  cors((req, callback) => {
    const reqOrigin = req.headers.origin;
    const corsConfig = {
      credentials: true,
      allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token", "Accept"],
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    };

    if (!reqOrigin) {
      return callback(null, { ...corsConfig, origin: true });
    }

    const reqHost = req.get("x-forwarded-host") || req.get("host") || "";
    const reqProto = req.get("x-forwarded-proto") || req.protocol || "https";
    const sameHostOrigins = reqHost ? [`https://${reqHost}`, `http://${reqHost}`, `${reqProto}://${reqHost}`] : [];

    const extraCors = (process.env.CORS_ORIGINS || "")
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter(Boolean);

    const allowedOrigins = [
      env.FRONTEND_ORIGIN,
      env.CLIENT_URL,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
      process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : "",
      process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : "",
      "https://campus-tracer.vercel.app",
      "https://github-tracer.vercel.app",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:5000",
      "http://127.0.0.1:5000",
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      ...sameHostOrigins,
      ...extraCors,
    ].filter(Boolean);

    const isAllowed =
      allowedOrigins.includes(reqOrigin) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin) ||
      /^https:\/\/(?:github-tracer|campus-tracer)(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(reqOrigin);

    if (isAllowed) {
      return callback(null, { ...corsConfig, origin: reqOrigin });
    }
    return callback(new ApiError(403, `Origin '${reqOrigin}' is not permitted by CORS.`));
  })
);

// Body parsers: verify callback captures rawBody for HMAC SHA-256 signature verification
app.use(
  express.json({
    limit: "16kb",
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: "16kb" }));

// Root route
app.get("/", (req, res) => {
  return new ApiResponse(200, "Campus Tracer API is running").send(res);
});

// Human-readable DB connection states
const dbStates = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

// GET /api/health - Returns DB connection status and server health
app.get(
  "/api/health",
  asyncHandler(async (req, res) => {
    const readyState = mongoose.connection.readyState;
    const isDbConnected = readyState === 1;

    const healthData = {
      status: isDbConnected ? "healthy" : "unhealthy",
      database: {
        state: dbStates[readyState] || "unknown",
        readyState,
        host: mongoose.connection.host || null,
        name: mongoose.connection.name || null,
      },
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };

    return new ApiResponse(
      isDbConnected ? 200 : 503,
      isDbConnected
        ? "System and database are healthy"
        : "Database is not connected",
      healthData
    ).send(res);
  })
);

// General API rate limiter across all /api routes (allows ~200 concurrent department users behind NAT)
app.use("/api", apiRateLimiter);

// API modules
app.get("/api/sync/cron", syncController.runCronSync);
app.get("/api/v1/sync/cron", syncController.runCronSync);
app.use("/api/auth", authRoutes);
app.use("/api/v1/auth", authRoutes);
app.get("/api/v1/session", authMiddleware, authController.getMe);
app.get("/api/v1/sync/status", authMiddleware, githubController.getSyncStatus);
app.post("/api/v1/sync/refresh", authMiddleware, githubController.triggerSync);

// Unified Dashboard (Student sees personal real telemetry; Faculty/Admin sees department overview)
const dashboardHandler = asyncHandler(async (req, res, next) => {
  if (req.user.role === "student") {
    if (req.user.status === "pending") {
      throw new ApiError(403, "Your account is awaiting department administrator approval.");
    }
    const studentId = req.user._id || req.user.id;
    const [overview, heatmap, languages, student, commits, personalMetrics] = await Promise.all([
      analyticsService.getOverview(studentId),
      analyticsService.getHeatmap(studentId),
      analyticsService.getLanguages(studentId),
      Student.findById(studentId).select("-__v").lean(),
      Commit.find({ studentId })
        .populate("repositoryId", "name fullName htmlUrl")
        .sort({ committedDate: -1 })
        .limit(10)
        .lean(),
      studentsService.getMyDashboard(studentId),
    ]);

    return new ApiResponse(200, "Student dashboard retrieved successfully", {
      studentId,
      student,
      rank: personalMetrics.rank,
      totalStudents: personalMetrics.totalStudents,
      score: personalMetrics.score,
      weeklyCommits: personalMetrics.weeklyCommits,
      weeklyGoal: personalMetrics.weeklyGoal,
      weeklyGoalPercent: personalMetrics.weeklyGoalPercent,
      onboardingCompleted: personalMetrics.onboardingCompleted,
      showOnLeaderboard: personalMetrics.showOnLeaderboard,
      summary: {
        commits: overview.totalCommits,
        repositories: overview.totalRepositories,
        pullRequests: personalMetrics.pullRequests,
        issues: personalMetrics.issues,
        reviews: personalMetrics.reviews,
        streak: overview.streak,
        activeDays: overview.activeDays,
        languages: overview.languagesCount,
        rank: personalMetrics.rank,
        totalStudents: personalMetrics.totalStudents,
        score: personalMetrics.score,
      },
      metrics: {
        totalCommits: overview.totalCommits,
        totalRepositories: overview.totalRepositories,
        totalPullRequests: personalMetrics.pullRequests,
        totalIssues: personalMetrics.issues,
        totalReviews: personalMetrics.reviews,
        currentStreak: overview.streak,
        longestStreak: overview.longestStreak,
        activeDays: overview.activeDays,
      },
      streak: overview.streak,
      longestStreak: overview.longestStreak,
      totalCommits: overview.totalCommits,
      totalRepositories: overview.totalRepositories,
      pullRequests: personalMetrics.pullRequests,
      issues: personalMetrics.issues,
      reviews: personalMetrics.reviews,
      activeDays: overview.activeDays,
      heatmap,
      languages,
      commits,
      syncStatus: student?.syncStatus || "pending",
      lastSyncedAt: student?.lastSyncedAt || null,
    }).send(res);
  } else {
    return adminController.getDashboard(req, res, next);
  }
});

app.get("/api/dashboard", authMiddleware, dashboardHandler);
app.get("/api/v1/dashboard", authMiddleware, dashboardHandler);

app.use("/api/students", studentRoutes);
app.use("/api/v1/students", studentRoutes);
app.use("/api/me", (req, res, next) => {
  req.url = `/me${req.url === "/" ? "" : req.url}`;
  return studentRoutes(req, res, next);
});
app.use("/api/v1/me", (req, res, next) => {
  req.url = `/me${req.url === "/" ? "" : req.url}`;
  return studentRoutes(req, res, next);
});
app.use("/api/github", githubRoutes);
app.use("/api/v1/github", githubRoutes);
app.use("/api/repositories", repositoryRoutes);
app.use("/api/v1/repositories", repositoryRoutes);
app.use("/api/commits", commitRoutes);
app.use("/api/v1/commits", commitRoutes);
app.use("/api/pull-requests", pullRequestRoutes);
app.use("/api/v1/pull-requests", pullRequestRoutes);
app.use("/api/issues", issueRoutes);
app.use("/api/v1/issues", issueRoutes);
app.use("/api/contributors", contributorsRoutes);
app.use("/api/v1/contributors", contributorsRoutes);
app.use("/api/analytics/contributors", contributorsRoutes);
app.use("/api/rankings", rankingsRoutes);
app.use("/api/v1/rankings", rankingsRoutes);
app.use("/api/analytics/rankings", rankingsRoutes);
app.use("/api/activity", activityRoutes);
app.use("/api/v1/activity", activityRoutes);
app.use("/api/webhooks", webhookRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/v1/analytics", analyticsRoutes);
app.get("/api/leaderboard", authMiddleware, analyticsController.getLeaderboard);
app.get("/api/v1/leaderboard", authMiddleware, analyticsController.getLeaderboard);
app.get("/api/public/stats", analyticsController.getPublicStats);
app.get("/api/v1/public/stats", analyticsController.getPublicStats);
app.use("/api/projects", projectRoutes);
app.use("/api/v1/projects", projectRoutes);
app.use("/api/milestones", milestoneRoutes);
app.use("/api/v1/milestones", milestoneRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/v1/reports", reportRoutes);
app.use("/api/technologies", technologyRoutes);
app.use("/api/v1/technologies", technologyRoutes);

// Support radar check-in endpoint
const handleSupportRadarCheckin = asyncHandler(async (req, res) => {
  const { studentId } = req.params;
  const student = await Student.findById(studentId);
  return new ApiResponse(
    200,
    `Check-in alert successfully sent to ${student?.name || "student"}.`
  ).send(res);
});
app.post("/api/support-radar/:studentId/check-in", authMiddleware, handleSupportRadarCheckin);
app.post("/api/v1/support-radar/:studentId/check-in", authMiddleware, handleSupportRadarCheckin);

app.use("/api/sync", syncRoutes);
app.use("/api/v1/sync", syncRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/v1/search", searchRoutes);
app.use("/api/export", exportRoutes);
app.use("/api/v1/export", exportRoutes);

// 404 handler for unmapped routes
app.use((req, res, next) => {
  next(new ApiError(404, `Route ${req.originalUrl} not found`));
});

// Central error handler
app.use(errorMiddleware);

export default app;
