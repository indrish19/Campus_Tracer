import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from server root or fallback to cwd
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config();

const requiredEnvVars = [
  "PORT",
  "NODE_ENV",
  "MONGODB_URI",
  "REDIS_URL",
  "JWT_SECRET",
  "JWT_EXPIRES_IN",
  "SESSION_SECRET",
  "CLIENT_URL",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "GITHUB_APP_ID",
  "GITHUB_APP_PRIVATE_KEY",
  "GITHUB_WEBHOOK_SECRET",
  "TOKEN_ENCRYPTION_KEY",
];

const rawTokenEncKey = process.env.TOKEN_ENC_KEY || process.env.TOKEN_ENCRYPTION_KEY;
if (rawTokenEncKey && !process.env.TOKEN_ENCRYPTION_KEY) {
  process.env.TOKEN_ENCRYPTION_KEY = rawTokenEncKey;
}

const missing = requiredEnvVars.filter(
  (key) => !process.env[key] || process.env[key].trim() === ""
);

if (missing.length > 0) {
  const errorMsg = `[CONFIG ERROR] Missing required environment variable(s):\n  - ${missing.join("\n  - ")}\nPlease configure them in server/.env following server/.env.example`;
  console.error(errorMsg);
  throw new Error(errorMsg);
}

export const env = Object.freeze({
  PORT: parseInt(process.env.PORT || "5000", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  MONGODB_URI: process.env.MONGODB_URI,
  REDIS_URL: process.env.REDIS_URL,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "7d",
  SESSION_SECRET: process.env.SESSION_SECRET,
  COOKIE_SECRET: (process.env.COOKIE_SECRET || process.env.SESSION_SECRET || process.env.JWT_SECRET || "").trim(),
  CLIENT_URL: process.env.CLIENT_URL || "http://localhost:5173",
  FRONTEND_ORIGIN: (process.env.FRONTEND_ORIGIN || process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, ""),
  GITHUB_CALLBACK_URL: (process.env.GITHUB_CALLBACK_URL || "").trim(),
  GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID,
  GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET,
  GITHUB_APP_ID: process.env.GITHUB_APP_ID,
  GITHUB_APP_PRIVATE_KEY: process.env.GITHUB_APP_PRIVATE_KEY,
  GITHUB_WEBHOOK_SECRET: process.env.GITHUB_WEBHOOK_SECRET,
  TOKEN_ENCRYPTION_KEY: process.env.TOKEN_ENCRYPTION_KEY || process.env.TOKEN_ENC_KEY,
  TOKEN_ENC_KEY: process.env.TOKEN_ENC_KEY || process.env.TOKEN_ENCRYPTION_KEY,
  ADMIN_USERNAME: process.env.ADMIN_USERNAME || "campus_admin",
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || "",
  ROLL_NUMBER_REGEX: process.env.ROLL_NUMBER_REGEX || "^([0-9]{2}[0-9A-Z]{8}|[0-9]{2}[A-Z]{2}[0-9]{3})$",
  ALLOWED_EMAIL_DOMAINS: (process.env.ALLOWED_EMAIL_DOMAINS || "gmrit.edu.in,campus.edu,student.campus.edu,faculty.campus.edu")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  DEMO_MODE: process.env.DEMO_MODE === "true",
  GITHUB_SERVER_TOKEN: process.env.GITHUB_SERVER_TOKEN || "",
  FACULTY_EMAILS: (process.env.FACULTY_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  ADMIN_EMAILS: (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  isProduction: process.env.NODE_ENV === "production",
  isDevelopment: process.env.NODE_ENV === "development",
});

export function isValidCampusRollNumber(raw) {
  const clean = String(raw || "").trim().toUpperCase();
  if (!clean) return false;
  if (/^[0-9]{2}[0-9A-Z]{5,12}$/i.test(clean)) return true;
  if (env.ROLL_NUMBER_REGEX) {
    try {
      return new RegExp(env.ROLL_NUMBER_REGEX, "i").test(clean);
    } catch {
      return false;
    }
  }
  return false;
}
