import crypto from "crypto";
import { env } from "../config/env.js";
import { ApiError } from "./ApiError.js";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16; // 16 bytes for AES-GCM IV

// Derive a guaranteed 32-byte key buffer from TOKEN_ENCRYPTION_KEY
const getKeyBuffer = () => {
  const rawKey = env.TOKEN_ENC_KEY || env.TOKEN_ENCRYPTION_KEY;
  if (!rawKey) {
    throw new ApiError(500, "TOKEN_ENC_KEY / TOKEN_ENCRYPTION_KEY is missing from environment.");
  }

  // If 64 hex characters, convert directly
  if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    return Buffer.from(rawKey, "hex");
  }

  // Otherwise SHA-256 hash to produce a strict 32-byte key
  return crypto.createHash("sha256").update(rawKey).digest();
};

/**
 * Encrypt a plaintext token using AES-256-GCM
 * Output format: iv:authTag:encryptedHex
 */
export const encryptToken = (plainText) => {
  if (!plainText) return null;

  try {
    const key = getKeyBuffer();
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

    let encrypted = cipher.update(plainText, "utf8", "hex");
    encrypted += cipher.final("hex");

    const authTag = cipher.getAuthTag().toString("hex");

    return `${iv.toString("hex")}:${authTag}:${encrypted}`;
  } catch (error) {
    throw new ApiError(500, `Encryption failed: ${error.message}`);
  }
};

/**
 * Decrypt an AES-256-GCM encrypted payload
 * Expects input format: iv:authTag:encryptedHex
 */
export const decryptToken = (encryptedPayload) => {
  if (!encryptedPayload) return null;

  try {
    const parts = encryptedPayload.split(":");
    if (parts.length !== 3) {
      throw new Error("Invalid encrypted token structure");
    }

    const [ivHex, authTagHex, encryptedHex] = parts;
    const key = getKeyBuffer();
    const iv = Buffer.from(ivHex, "hex");
    const authTag = Buffer.from(authTagHex, "hex");

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedHex, "hex", "utf8");
    decrypted += decipher.final("utf8");

    return decrypted;
  } catch (error) {
    throw new ApiError(500, `Decryption failed: ${error.message}`);
  }
};
