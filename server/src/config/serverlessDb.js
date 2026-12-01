import mongoose from "mongoose";
import { env } from "./env.js";

/**
 * Ensures a single cached MongoDB Atlas connection for Vercel serverless invocations
 * without calling process.exit(1) on transient errors.
 */
export async function ensureServerlessDb() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!globalThis._campusMongoosePromise) {
    globalThis._campusMongoosePromise = mongoose
      .connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
      })
      .catch((err) => {
        globalThis._campusMongoosePromise = null;
        throw err;
      });
  }

  await globalThis._campusMongoosePromise;
  return mongoose.connection;
}
