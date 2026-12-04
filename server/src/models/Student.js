import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

const studentSchema = new mongoose.Schema(
  {
    rollNumber: {
      type: String,
      required: [true, "Roll number is required"],
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    rollNo: {
      type: String,
      trim: true,
      uppercase: true,
      sparse: true,
      index: true,
    },
    fullName: {
      type: String,
      required: [true, "Full name is required"],
      trim: true,
      maxlength: [100, "Name cannot exceed 100 characters"],
    },
    name: {
      type: String,
      trim: true,
    },
    universityEmail: {
      type: String,
      required: [true, "University email is required"],
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        "Please provide a valid email address",
      ],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
    },
    department: {
      type: String,
      required: [true, "Department is required"],
      trim: true,
      enum: {
        values: ["CSE", "ECE", "EEE", "MECH", "CIVIL", "IT", "AIDS", "CSBS"],
        message: "{VALUE} is not a valid department",
      },
      default: "CSE",
      index: true,
    },
    batch: {
      type: String,
      required: [true, "Academic batch is required"],
      trim: true,
      match: [/^\d{4}-\d{4}$/, "Batch must be in YYYY-YYYY format"],
      default: "2024-2028",
      index: true,
    },
    section: {
      type: String,
      trim: true,
      uppercase: true,
      default: "A",
    },
    githubUsername: {
      type: String,
      required: [true, "GitHub username is required"],
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    githubId: {
      type: String,
      default: null,
    },
    githubVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    githubVerifiedAt: {
      type: Date,
      default: null,
    },
    githubCreatedAt: {
      type: Date,
      default: null,
    },
    githubFollowers: {
      type: Number,
      default: 0,
    },
    avatarUrl: {
      type: String,
      default: "",
    },
    avatar: {
      type: String,
      default: "",
    },
    bio: {
      type: String,
      default: "",
    },
    publicRepoCount: {
      type: Number,
      default: 0,
    },
    trackAllPublicRepos: {
      type: Boolean,
      default: true,
    },
    trackedRepositories: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Repository",
      },
    ],
    status: {
      type: String,
      enum: ["enrolled", "pending", "active", "inactive", "suspended"],
      default: "active",
      index: true,
    },
    consentGiven: {
      type: Boolean,
      default: false,
    },
    consentAt: {
      type: Date,
      default: null,
    },
    showOnLeaderboard: {
      type: Boolean,
      default: true,
    },
    weeklyGoal: {
      type: Number,
      default: 10,
    },
    onboardingCompleted: {
      type: Boolean,
      default: false,
    },
    facultyNotes: [
      {
        authorId: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", default: null },
        authorName: { type: String, default: "Faculty" },
        note: { type: String, required: true, trim: true, maxlength: 1000 },
        createdAt: { type: Date, default: Date.now },
      },
    ],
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
    passwordHash: {
      type: String,
      select: false,
      default: null,
    },
    failedAttempts: {
      type: Number,
      default: 0,
    },
    lockUntil: {
      type: Date,
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    role: {
      type: String,
      enum: ["student"],
      default: "student",
      index: true,
    },
    registeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Staff",
      default: null,
    },
    registeredAt: {
      type: Date,
      default: Date.now,
    },
    ownershipVerifiedAt: {
      type: Date,
      default: null,
    },
    lastSyncedAt: {
      type: Date,
      default: null,
      index: true,
    },
    syncStatus: {
      type: String,
      enum: ["pending", "in_progress", "synced", "failed"],
      default: "pending",
      index: true,
    },
    currentStreak: {
      type: Number,
      default: 0,
    },
    longestStreak: {
      type: Number,
      default: 0,
    },
    totalContributions: {
      type: Number,
      default: 0,
    },
    activityScore: {
      type: Number,
      default: 0,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    githubAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GithubAccount",
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Synchronize legacy alias fields automatically before validation
studentSchema.pre("validate", function () {
  if (this.fullName && !this.name) this.name = this.fullName;
  if (this.name && !this.fullName) this.fullName = this.name;
  if (this.universityEmail && !this.email) this.email = this.universityEmail;
  if (this.email && !this.universityEmail) this.universityEmail = this.email;
  if (!this.rollNumber && this.rollNo) {
    this.rollNumber = this.rollNo;
  }
  if (!this.rollNumber) {
    const rnd = Math.floor(Math.random() * 800 + 100);
    this.rollNumber = `24CS${rnd}`;
  }
  if (!this.rollNo && this.rollNumber) {
    this.rollNo = this.rollNumber;
  }
  if (!this.githubUsername) {
    this.githubUsername = `student_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  }
  if (!this.batch) this.batch = "2024-2028";
  if (!this.department) this.department = "CSE";
  if (this.avatarUrl && !this.avatar) this.avatar = this.avatarUrl;
  if (this.avatar && !this.avatarUrl) this.avatarUrl = this.avatar;
  if (this.status) {
    this.isActive = ["active", "enrolled", "pending"].includes(this.status);
  } else if (this.isActive !== undefined) {
    this.status = this.isActive ? "active" : "inactive";
  }
});

// Compound & unique partial indexes for fast querying and identity uniqueness
studentSchema.index(
  { githubId: 1 },
  {
    name: "githubId_unique_string",
    unique: true,
    partialFilterExpression: { githubId: { $type: "string" } },
  }
);
studentSchema.index({ department: 1, batch: 1, status: 1 });
studentSchema.index({ department: 1, status: 1 });
studentSchema.index({ fullName: "text", rollNumber: "text", githubUsername: "text" });

// Instance method to check temporary password lockout
studentSchema.methods.isLocked = function () {
  return Boolean(this.lockUntil && this.lockUntil.getTime() > Date.now());
};

// Instance method to compare candidate password against passwordHash
studentSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.passwordHash) return false;
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

// Instance method to generate signed JWT token for Student
studentSchema.methods.generateAuthToken = function (expiresIn = "7d") {
  return jwt.sign(
    {
      id: this._id,
      email: this.universityEmail || this.email,
      role: "student",
      username: this.githubUsername,
      name: this.fullName || this.name,
      type: "student",
      tokenVersion: this.tokenVersion || 0,
    },
    env.JWT_SECRET,
    {
      expiresIn: expiresIn || env.JWT_EXPIRES_IN,
    }
  );
};

export const Student =
  mongoose.models.Student || mongoose.model("Student", studentSchema);
