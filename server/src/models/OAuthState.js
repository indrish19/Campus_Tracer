import mongoose from "mongoose";

const oAuthStateSchema = new mongoose.Schema(
  {
    state: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    intent: {
      type: String,
      enum: ["register", "login"],
      default: "register",
    },
    registrationId: {
      type: String,
      default: "",
    },
    consentGiven: {
      type: Boolean,
      default: false,
    },
    typedUsername: {
      type: String,
      default: "",
    },
    codeVerifier: {
      type: String,
      default: "",
    },
    redirectUri: {
      type: String,
      required: true,
    },
    clientOrigin: {
      type: String,
      required: true,
    },
    delivery: {
      type: String,
      enum: ["popup", "redirect"],
      default: "popup",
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

export const OAuthState = mongoose.model("OAuthState", oAuthStateSchema);
