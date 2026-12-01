import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serviceDir = path.resolve(__dirname, "..");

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
const localFallback = isVercel ? {} : parseEnvFile(path.join(serviceDir, ".env"));

const getEnv = (key) => {
  const val = process.env[key];
  if (val !== undefined && val.trim() !== "") return val.trim();
  const fallback = localFallback[key];
  return fallback !== undefined && fallback.trim() !== "" ? fallback.trim() : "";
};

const requiredVars = [
  "VITE_DATA_SOURCE",
  "VITE_API_BASE_URL",
  "VITE_FEATURE_LEADERBOARD",
  "VITE_DEMO_MODE",
];

const missing = requiredVars.filter((k) => !getEnv(k));

if (missing.length > 0) {
  console.error("\n[CLIENT DEPLOY BLOCKED] Missing required environment variable(s):");
  for (const k of missing) console.error(`  - ${k}`);
  console.error("\nAdd them in Vercel -> Project Settings -> Environment Variables.\n");
  process.exit(1);
}

console.log(`[CLIENT ENV CHECK PASSED] All ${requiredVars.length} required VITE_* variables are set.`);
