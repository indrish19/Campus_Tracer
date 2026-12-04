import mongoose from "mongoose";

const pendingRegistrationSchema = new mongoose.Schema(
  {
    fields: {
      fullName: { type: String, required: true, trim: true },
      rollNo: { type: String, required: true, trim: true, uppercase: true },
      email: { type: String, required: true, trim: true, lowercase: true },
      department: { type: String, required: true, trim: true, uppercase: true, default: "CSE" },
      batch: { type: String, required: true, trim: true, default: "2024-2028" },
    },
    passwordHash: {
      type: String,
      required: true,
    },
    consent: {
      type: Boolean,
      default: false,
    },
    consentAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
  },
  {
    timestamps: true,
  }
);

export const PendingRegistration = mongoose.model(
  "PendingRegistration",
  pendingRegistrationSchema
);
