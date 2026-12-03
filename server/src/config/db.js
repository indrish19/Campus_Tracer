import mongoose from "mongoose";
import { env } from "./env.js";
import { logger } from "../utils/logger.js";

export const connectDB = async () => {
  try {
    const conn = await mongoose.connect(env.MONGODB_URI, {
      maxPoolSize: 20,
      minPoolSize: 2,
      maxIdleTimeMS: 30000,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    });
    logger.info(`MongoDB Atlas connected: ${conn.connection.host}`);
    return conn;
  } catch (error) {
    logger.error(`MongoDB Atlas connection error: ${error.message}`);
    process.exit(1);
  }
};

mongoose.connection.on("disconnected", () => {
  logger.warn("MongoDB Atlas connection disconnected.");
});

mongoose.connection.on("error", (err) => {
  logger.error(`MongoDB Atlas connection runtime error: ${err.message}`);
});
