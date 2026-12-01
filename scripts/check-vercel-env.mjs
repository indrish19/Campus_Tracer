import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const result = {};
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

const isVercel = Boolean(process.env.VERCEL);

// Locally, allow fallback to client/.env and server/.env when not running in Vercel
const localFallback = isVercel
  ? {}
  : {
      ...parseEnvFile(path.join(rootDir, "server", ".env")),
      ...parseEnvFile(path.join(rootDir, "client", ".env")),
    };

const getEnv = (key) => {
  const val = process.env[key];
  if (val !== undefined && val.trim() !== "") return val.trim();
  const fallback = localFallback[key];
  return fallback !== undefined && fallback.trim() !== "" ? fallback.trim() : "";
};

const requiredFrontendVars = [
  "VITE_DATA_SOURCE",
  "VITE_API_BASE_URL",
  "VITE_FEATURE_LEADERBOARD",
  "VITE_DEMO_MODE",
];

const requiredBackendVars = [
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

const recommendedOptionalVars = [
  "GITHUB_SERVER_TOKEN",
  "ADMIN_USERNAME",
  "ADMIN_PASSWORD",
  "ROLL_NUMBER_REGEX",
  "ALLOWED_EMAIL_DOMAINS",
  "DEMO_MODE",
];

const missingFrontend = requiredFrontendVars.filter((k) => !getEnv(k));
const missingBackend = requiredBackendVars.filter((k) => !getEnv(k));
const missingOptional = recommendedOptionalVars.filter((k) => !getEnv(k));

if (missingFrontend.length > 0 || missingBackend.length > 0) {
  console.error("\n[DEPLOY BLOCKED] Missing required environment variable(s):");
  if (missingFrontend.length > 0) {
    console.error("  Frontend (VITE_*):");
    for (const k of missingFrontend) console.error(`    - ${k}`);
  }
  if (missingBackend.length > 0) {
    console.error("  Backend (Server):");
    for (const k of missingBackend) console.error(`    - ${k}`);
  }
  console.error(
    "\nAdd all missing variables in Vercel -> Project Settings -> Environment Variables before deploying.\n"
  );
  process.exit(1);
}

if (missingOptional.length > 0) {
  console.warn(
    `[ENV NOTICE] Optional/defaulted variables not explicitly set: ${missingOptional.join(", ")}`
  );
}

console.log(
  `[ENV CHECK PASSED] All ${requiredFrontendVars.length} frontend and ${requiredBackendVars.length} backend required environment variables are present.`
);
