import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

const staffSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: [true, "Username is required"],
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
      match: [
        /^[a-z0-9_-]{3,38}$/,
        "Username must be 3-38 alphanumeric characters, underscores or dashes",
      ],
    },
    name: {
      type: String,
      required: [true, "Full name is required"],
      trim: true,
      maxlength: [100, "Name cannot exceed 100 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        "Please provide a valid email address",
      ],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [12, "Password must be at least 12 characters long"],
      select: false,
    },
    role: {
      type: String,
      enum: ["admin", "faculty", "coordinator"],
      default: "faculty",
      required: true,
      index: true,
    },
    department: {
      type: String,
      trim: true,
      default: "General",
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
    },
    lockUntil: {
      type: Date,
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    resetPasswordTokenHash: {
      type: String,
      select: false,
      default: null,
    },
    resetPasswordExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.password;
        delete ret.__v;
        return ret;
      },
    },
  }
);

/**
 * Checks if the account is currently locked out
 */
staffSchema.methods.isLocked = function () {
  return Boolean(this.lockUntil && this.lockUntil.getTime() > Date.now());
};

/**
 * Compares candidate password with hashed password
 */
staffSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

/**
 * Generates JWT access token for Staff
 */
staffSchema.methods.generateAuthToken = function (expiresIn = "15m") {
  return jwt.sign(
    {
      id: this._id,
      role: this.role,
      username: this.username,
      type: "staff",
      tokenVersion: this.tokenVersion || 0,
    },
    env.JWT_SECRET,
    { expiresIn }
  );
};

export const Staff = mongoose.model("Staff", staffSchema);
