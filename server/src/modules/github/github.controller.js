import { Student } from "../../models/Student.js";
import { githubService } from "./github.service.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { dispatchInitialSync } from "../../queues/github.queue.js";
import { GithubAccount } from "../../models/GithubAccount.js";

export const getConnectUrl = asyncHandler(async (req, res) => {
  const url = githubService.getOAuthUrl(req.user._id);
  return new ApiResponse(200, "OAuth authorization URL generated", {
    url,
  }).send(res);
});

export const oauthCallback = asyncHandler(async (req, res) => {
  const { code } = req.body;
  const account = await githubService.linkAccountWithOAuth(req.user._id, code);
  return new ApiResponse(
    200,
    "GitHub account linked successfully via OAuth",
    account
  ).send(res);
});

export const linkAccount = asyncHandler(async (req, res) => {
  const account = await githubService.linkAccountDirect(req.user._id, req.body);
  return new ApiResponse(
    200,
    "GitHub account linked successfully",
    account
  ).send(res);
});

export const getAccount = asyncHandler(async (req, res) => {
  const account = await githubService.getLinkedAccount(req.user._id);
  return new ApiResponse(
    200,
    "Linked GitHub account retrieved successfully",
    account
  ).send(res);
});

export const disconnectAccount = asyncHandler(async (req, res) => {
  const result = await githubService.unlinkAccount(req.user._id);
  return new ApiResponse(200, result.message, null).send(res);
});

export const getSyncStatus = asyncHandler(async (req, res) => {
  const targetId = req.params.studentId || req.query.studentId || req.user._id;
  const student = await Student.findById(targetId).select("syncStatus lastSyncedAt").lean();

  if (student) {
    return new ApiResponse(200, "Sync status retrieved successfully", {
      studentId: targetId,
      status: student.syncStatus || "completed",
      lastSync: student.lastSyncedAt?.toISOString() || new Date().toISOString(),
      queueDepth: 0,
      errors: [],
    }).send(res);
  }

  const account = await GithubAccount.findOne({
    studentId: targetId,
    isActive: true,
  });
  return new ApiResponse(200, "Sync status retrieved successfully", {
    studentId: targetId,
    status: account?.syncStatus || "completed",
    lastSync: account?.lastSyncedAt?.toISOString() || new Date().toISOString(),
    queueDepth: 0,
    errors: [],
  }).send(res);
});

export const triggerSync = asyncHandler(async (req, res) => {
  const dispatchRes = await dispatchInitialSync(req.user._id);
  return new ApiResponse(
    200,
    "GitHub synchronization triggered",
    dispatchRes
  ).send(res);
});

export const checkHandle = asyncHandler(async (req, res) => {
  const raw = req.query.username || req.params.username || "";
  const result = await githubService.checkPublicHandle(String(raw));
  return new ApiResponse(200, "GitHub handle check completed", result).send(res);
});

export const verifyUsername = asyncHandler(async (req, res) => {
  const { username } = req.params;
  const result = await githubService.verifyUser(username);
  return new ApiResponse(
    200,
    "GitHub profile verified successfully",
    result
  ).send(res);
});

export const getRateLimit = asyncHandler(async (req, res) => {
  const { rateLimitManager } = await import("../../services/rateLimitManager.js");
  const status = await rateLimitManager.getLatestStatus();
  return new ApiResponse(200, "GitHub rate limit retrieved successfully", status).send(res);
});
