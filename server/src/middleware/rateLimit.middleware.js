import rateLimit from "express-rate-limit";
import { ApiError } from "../utils/ApiError.js";
import { AuditLog } from "../models/AuditLog.js";

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window for general API traffic
  max: 300, // Accommodates ~200 simultaneous department users behind campus NAT
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    req.path === "/health" ||
    req.path === "/api/health" ||
    req.path === "/sync/cron" ||
    req.path === "/api/sync/cron",
  handler: (req, res, next) => {
    next(new ApiError(429, "Rate limit exceeded. Please retry in a moment."));
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30, // Limit each IP+account (or IP fallback) to 30 requests per window
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const ip =
      req.ip ||
      req.headers["x-forwarded-for"] ||
      req.socket?.remoteAddress ||
      "unknown_ip";
    const id = (
      req.body?.identifier ||
      req.body?.email ||
      req.body?.rollNo ||
      req.body?.username ||
      ""
    )
      .toString()
      .trim()
      .toLowerCase();
    return id ? `${ip}:${id}` : ip;
  },
  handler: (req, res, next) => {
    next(
      new ApiError(
        429,
        "Too many authentication attempts, please try again after 15 minutes."
      )
    );
  },
});

/**
 * Staff login rate limiter:
 * 100 attempts in development/demo mode, 5 attempts in strict production
 */
export const staffLoginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === "production" && process.env.DEMO_MODE !== "true" ? 5 : 100,
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const ip =
      req.ip ||
      req.headers["x-forwarded-for"] ||
      req.socket?.remoteAddress ||
      "unknown_ip";
    const username = (
      req.body?.username ||
      req.body?.email ||
      "anonymous"
    )
      .trim()
      .toLowerCase();
    return `${ip}:${username}`;
  },
  handler: async (req, res, next) => {
    const username = (
      req.body?.username ||
      req.body?.email ||
      "anonymous"
    )
      .trim()
      .toLowerCase();

    try {
      await AuditLog.create({
        actorId: null,
        actorRole: "anonymous",
        action: "STAFF_LOGIN_RATE_LIMITED",
        targetType: "Staff",
        targetId: username,
        details: {
          ip: req.ip || "",
          username,
          message: "Rate limit exceeded (5 attempts per 15 minutes)",
        },
        ipAddress: req.ip || "",
        userAgent: req.get("user-agent") || "",
      });
    } catch (_) {
      // Best effort audit logging
    }

    next(
      new ApiError(
        429,
        "Too many login attempts for this user. Please try again after 15 minutes."
      )
    );
  },
});
