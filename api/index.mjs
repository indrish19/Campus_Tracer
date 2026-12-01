import app from "../server/src/app.js";
import { ensureServerlessDb } from "../server/src/config/serverlessDb.js";

// Required behind Vercel's reverse proxy for accurate client IP & rate limiting
app.set("trust proxy", 1);

export default async function handler(req, res) {
  await ensureServerlessDb();
  return app(req, res);
}
