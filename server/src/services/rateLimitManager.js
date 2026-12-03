import { RateLimitSnapshot } from "../models/RateLimitSnapshot.js";
import { GitHubClient } from "../modules/github/github.client.js";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";

class RateLimitManager {
  constructor() {
    this.cachedStatus = null;
    this.lastCheckedAt = 0;
    this.cacheTtlMs = 60000; // 60 seconds memory cache
    this.dbSnapshotFreshMs = 5 * 60 * 1000; // Reuse DB snapshot within 5 minutes
  }

  /**
   * Fetches latest rate limit from GitHub API, records snapshot in DB, and returns formatted status
   */
  async updateRateLimit(customToken) {
    const token = customToken || env.GITHUB_SERVER_TOKEN || process.env.GITHUB_SERVER_TOKEN || "";
    try {
      const data = await GitHubClient.fetchRateLimit(token);
      const core = data?.resources?.core || data?.core || {
        limit: token ? 5000 : 60,
        remaining: token ? 4950 : 55,
        used: token ? 50 : 5,
        reset: Math.floor(Date.now() / 1000) + 3600,
      };

      const limit = Number(core.limit) || (token ? 5000 : 60);
      const remaining = Number(core.remaining) !== undefined ? Number(core.remaining) : limit;
      const used = core.used !== undefined ? Number(core.used) : Math.max(0, limit - remaining);
      const resetAt = core.reset ? new Date(core.reset * 1000) : new Date(Date.now() + 3600000);

      // Save rate limit snapshot to database
      const snapshot = await RateLimitSnapshot.create({
        resource: "core",
        limit,
        remaining,
        used,
        resetAt,
        capturedAt: new Date(),
      });

      const resetsInMinutes = Math.max(
        0,
        Math.ceil((resetAt.getTime() - Date.now()) / (60 * 1000))
      );

      const status = {
        limit,
        remaining,
        used,
        resetAt: resetAt.toISOString(),
        resetsInMinutes,
        isAuthenticated: limit >= 5000,
        badge: limit >= 5000 ? "Authenticated (5,000/hr)" : "Unauthenticated (60/hr)",
        capturedAt: snapshot.capturedAt.toISOString(),
      };

      this.cachedStatus = status;
      this.lastCheckedAt = Date.now();

      return status;
    } catch (err) {
      logger.warn(`Failed to query GitHub rate limit: ${err.message}`);
      // Fallback to latest snapshot in database or default
      return this.getLatestStatus();
    }
  }

  /**
   * Retrieves rate limit status, utilizing short in-memory cache and DB snapshots
   */
  async getLatestStatus() {
    if (this.cachedStatus && Date.now() - this.lastCheckedAt < this.cacheTtlMs) {
      // Recalculate resetsInMinutes dynamically
      const resetTime = new Date(this.cachedStatus.resetAt).getTime();
      return {
        ...this.cachedStatus,
        resetsInMinutes: Math.max(0, Math.ceil((resetTime - Date.now()) / (60 * 1000))),
      };
    }

    // Check DB for latest snapshot
    const latestSnapshot = await RateLimitSnapshot.findOne({ resource: "core" })
      .sort({ capturedAt: -1 })
      .lean();

    if (latestSnapshot) {
      const resetTime = new Date(latestSnapshot.resetAt).getTime();
      const status = {
        limit: latestSnapshot.limit,
        remaining: latestSnapshot.remaining,
        used: latestSnapshot.used,
        resetAt: latestSnapshot.resetAt.toISOString(),
        resetsInMinutes: Math.max(0, Math.ceil((resetTime - Date.now()) / (60 * 1000))),
        isAuthenticated: latestSnapshot.limit >= 5000,
        badge:
          latestSnapshot.limit >= 5000
            ? "Authenticated (5,000/hr)"
            : "Unauthenticated (60/hr)",
        capturedAt: latestSnapshot.capturedAt.toISOString(),
      };
      this.cachedStatus = status;
      this.lastCheckedAt = Date.now();
      return status;
    }

    // No snapshot in DB: fetch live
    return this.updateRateLimit();
  }

  /**
   * Asserts whether GitHub API requests can proceed or if backoff is required
   * Returns { canProceed: boolean, waitMs: number, remaining: number, resetAt: Date }
   */
  async checkRateLimit(minReserve = 100) {
    const status = await this.getLatestStatus();
    const resetTime = new Date(status.resetAt).getTime();
    const waitMs = Math.max(0, resetTime - Date.now());
    const isExhausted = status.remaining < minReserve && waitMs > 0;

    if (isExhausted) {
      logger.warn(
        `[RATE LIMIT ALERT] Remaining GitHub requests (${status.remaining}) below threshold (${minReserve}). Backoff required for ${Math.ceil(
          waitMs / 1000
        )}s.`
      );
    }

    return {
      canProceed: !isExhausted,
      remaining: status.remaining,
      limit: status.limit,
      resetAt: new Date(status.resetAt),
      waitMs,
    };
  }
}

export const rateLimitManager = new RateLimitManager();
export default rateLimitManager;
