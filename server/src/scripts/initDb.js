import mongoose from "mongoose";
import { env } from "../config/env.js";
import {
  Staff,
  Student,
  Repository,
  Commit,
  PullRequest,
  Issue,
  Review,
  Contribution,
  ActivityEvent,
  Setting,
  SyncRun,
  RateLimitSnapshot,
  AuditLog,
  GithubAccount,
  Milestone,
  Notification,
  Project,
  Technology,
  WebhookDelivery,
} from "../models/index.js";

const DEFAULT_SETTINGS = [
  {
    key: "scoring_weights",
    value: {
      commits: 30,
      pullRequests: 20,
      issues: 10,
      codeReviews: 15,
      repositories: 15,
      activeDays: 10,
    },
  },
  {
    key: "sync_configuration",
    value: {
      syncIntervalMinutes: 15,
      trackAllPublicReposDefault: true,
      maxTrackedReposPerStudent: 50,
      autoSyncNewRegistrations: true,
    },
  },
  {
    key: "rate_limit_policy",
    value: {
      minRemainingReserve: 100,
      backoffThreshold: 500,
      useAuthenticatedHeader: true,
    },
  },
  {
    key: "require_approval",
    value: {
      enabled: false,
    },
  },
  {
    key: "allowed_email_domains",
    value: {
      domains: env.ALLOWED_EMAIL_DOMAINS,
    },
  },
  {
    key: "inactivity_rule",
    value: {
      days: 14,
    },
  },
];

export async function initDb(options = { exitOnComplete: true }) {
  console.log("==================================================");
  console.log("   GitHub Insight Campus - Database Initialization");
  console.log("==================================================");

  try {
    if (mongoose.connection.readyState === 0) {
      console.log("[DB:INIT] Connecting to MongoDB...");
      await mongoose.connect(env.MONGODB_URI);
      console.log("[DB:INIT] Connected to MongoDB Atlas successfully.");
    }

    const models = [
      { name: "Staff", model: Staff },
      { name: "Student", model: Student },
      { name: "Repository", model: Repository },
      { name: "Commit", model: Commit },
      { name: "PullRequest", model: PullRequest },
      { name: "Issue", model: Issue },
      { name: "Review", model: Review },
      { name: "Contribution", model: Contribution },
      { name: "ActivityEvent", model: ActivityEvent },
      { name: "Setting", model: Setting },
      { name: "SyncRun", model: SyncRun },
      { name: "RateLimitSnapshot", model: RateLimitSnapshot },
      { name: "AuditLog", model: AuditLog },
      { name: "GithubAccount", model: GithubAccount },
      { name: "Milestone", model: Milestone },
      { name: "Notification", model: Notification },
      { name: "Project", model: Project },
      { name: "Technology", model: Technology },
      { name: "WebhookDelivery", model: WebhookDelivery },
    ];

    console.log(`[DB:INIT] Synchronizing indexes for ${models.length} collections...`);
    for (const { name, model } of models) {
      try {
        await model.createIndexes();
        const indexes = await model.collection.indexes();
        console.log(`  ✓ ${name.padEnd(20)}: ${indexes.length} indexes synchronized`);
      } catch (idxErr) {
        if (idxErr.codeName === "IndexKeySpecsConflict" || idxErr.codeName === "IndexOptionsConflict" || idxErr.message.includes("already exists with the same name")) {
          try {
            console.log(`  ↻ Re-syncing indexes for ${name}...`);
            await model.syncIndexes();
            const indexes = await model.collection.indexes();
            console.log(`  ✓ ${name.padEnd(20)}: ${indexes.length} indexes synchronized (post-sync)`);
          } catch (syncErr) {
            console.warn(`  ⚠ Warning syncing indexes for ${name}: ${syncErr.message}`);
          }
        } else {
          console.warn(`  ⚠ Warning indexing ${name}: ${idxErr.message}`);
        }
      }
    }

    console.log("[DB:INIT] Initializing default application settings...");
    for (const setting of DEFAULT_SETTINGS) {
      const existing = await Setting.findOne({ key: setting.key });
      if (!existing) {
        await Setting.create(setting);
        console.log(`  ✓ Seeded default setting: '${setting.key}'`);
      } else {
        console.log(`  - Setting '${setting.key}' already present.`);
      }
    }

    console.log("==================================================");
    console.log("   Database initialization completed successfully!");
    console.log("==================================================");

    if (options.exitOnComplete) {
      await mongoose.disconnect();
      process.exit(0);
    }
  } catch (err) {
    console.error("[DB:INIT FATAL ERROR]:", err);
    if (options.exitOnComplete) {
      process.exit(1);
    } else {
      throw err;
    }
  }
}

// Execute when invoked directly from CLI
if (process.argv[1]?.endsWith("initDb.js")) {
  initDb({ exitOnComplete: true });
}
