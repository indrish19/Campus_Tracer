import express from "express";
import app from "./app.js";
import { ensureServerlessDb } from "./config/serverlessDb.js";

const vercelApp = express();

// Required behind Vercel's reverse proxy for accurate client IP & rate limiting
vercelApp.set("trust proxy", 1);

// Ensure MongoDB Atlas connection is ready before any route in app.js runs
vercelApp.use(async (req, res, next) => {
  try {
    await ensureServerlessDb();
    next();
  } catch (err) {
    next(err);
  }
});

vercelApp.use(app);

export default vercelApp;
