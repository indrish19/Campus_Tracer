import axios from "axios";
import { Repository } from "../../models/Repository.js";
import { GithubAccount } from "../../models/GithubAccount.js";
import { Student } from "../../models/Student.js";
import { Commit } from "../../models/Commit.js";
import { PullRequest } from "../../models/PullRequest.js";
import { Issue } from "../../models/Issue.js";
import { GitHubClient } from "../github/github.client.js";
import { ApiError } from "../../utils/ApiError.js";
import { logger } from "../../utils/logger.js";
import { env } from "../../config/env.js";
import { dispatchRepositorySync } from "../../queues/github.queue.js";

const REPO_CACHE_TTL_MS = 5 * 60 * 1000;
const repoVerifyCache = new Map();

function parseRepoInput(input) {
  if (!input || typeof input !== "string") {
    throw new ApiError(400, "Repository input is required (owner/repo or GitHub URL)");
  }
  let str = input.trim();
  // Remove trailing slashes and .git
  str = str.replace(/\/+$/, "").replace(/\.git$/, "");

  // Match URL: https://github.com/owner/repo
  const urlMatch = str.match(/github\.com\/([^/]+)\/([^/]+)/i);
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2] };
  }

  // Match owner/repo
  const parts = str.split("/");
  if (parts.length === 2 && parts[0] && parts[1]) {
    return { owner: parts[0], repo: parts[1] };
  }

  throw new ApiError(400, "Invalid repository format. Please provide 'owner/repo' or a GitHub repository URL.");
}

export class RepositoryService {
  /**
   * Fetches paginated repositories with filters and role-based data isolation
   */
  async getRepositories({
    requester,
    targetStudentId,
    page = 1,
    limit = 10,
    search = "",
    language = "",
    isFork,
    isTracking,
    sort = "pushedAt",
    order = "desc",
  }) {
    const query = {};

    // Enforce student data isolation: students can only access their own repositories
    if (requester.role === "student") {
      query.studentId = requester._id;
    } else if (targetStudentId && targetStudentId !== "all") {
      query.$or = [{ studentId: targetStudentId }, { student: targetStudentId }];
    }

    if (search && search.trim()) {
      const s = search.trim();
      query.$or = [
        { name: { $regex: s, $options: "i" } },
        { description: { $regex: s, $options: "i" } },
        { fullName: { $regex: s, $options: "i" } },
        { primaryLanguage: { $regex: s, $options: "i" } },
      ];
    }

    if (language && language !== "all" && language !== "All") {
      query.primaryLanguage = { $regex: new RegExp(`^${language}$`, "i") };
    }

    if (isFork !== undefined) {
      query.isFork = isFork === "true" || isFork === true;
    }

    if (isTracking !== undefined) {
      const trackingBool = isTracking === "true" || isTracking === true;
      query.$or = [{ isTracking: trackingBool }, { isTracked: trackingBool }];
    }

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const perPage = Math.max(1, Math.min(100, parseInt(limit, 10) || 10));
    const skip = (currentPage - 1) * perPage;

    const sortOptions = {};
    const validSortFields = [
      "pushedAt",
      "stargazersCount",
      "stars",
      "forksCount",
      "name",
      "createdAt",
      "commitCount",
      "prCount",
      "openIssues",
      "updatedAt",
    ];
    const sortField = validSortFields.includes(sort) ? sort : "updatedAt";
    sortOptions[sortField] = order === "asc" ? 1 : -1;

    const [repositories, totalCount] = await Promise.all([
      Repository.find(query)
        .sort(sortOptions)
        .skip(skip)
        .limit(perPage)
        .populate("studentId", "fullName rollNumber githubUsername department")
        .populate("trackedBy", "name email role")
        .lean(),
      Repository.countDocuments(query),
    ]);

    const totalPages = Math.ceil(totalCount / perPage) || 1;

    // Normalize for shared UI contract
    const items = repositories.map((r) => ({
      id: String(r._id),
      _id: String(r._id),
      githubRepoId: r.githubRepoId,
      name: r.name,
      fullName: r.fullName || `${r.owner?.login || "repo"}/${r.name}`,
      description: r.description || "",
      language: r.primaryLanguage || "Unknown",
      primaryLanguage: r.primaryLanguage || "Unknown",
      visibility: r.visibility || (r.isPrivate ? "private" : "public"),
      selected: Boolean(r.isTracking ?? r.isTracked),
      isTracking: Boolean(r.isTracking ?? r.isTracked),
      isTracked: Boolean(r.isTracked ?? r.isTracking),
      stars: r.stars ?? r.stargazersCount ?? 0,
      stargazersCount: r.stars ?? r.stargazersCount ?? 0,
      forks: r.forks ?? r.forksCount ?? 0,
      forksCount: r.forks ?? r.forksCount ?? 0,
      openIssues: r.openIssues ?? r.openIssuesCount ?? 0,
      openIssuesCount: r.openIssues ?? r.openIssuesCount ?? 0,
      commitCount: r.commitCount || 0,
      prCount: r.prCount || 0,
      contributorCount: r.contributorCount || 1,
      defaultBranch: r.defaultBranch || "main",
      htmlUrl: r.htmlUrl || `https://github.com/${r.fullName}`,
      owner: r.owner || { login: "github", id: "0", avatarUrl: "" },
      student: r.studentId || null,
      courseRef: r.courseRef || "",
      lastSyncedAt: r.lastSyncedAt || r.updatedAt,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
      health: 95,
    }));

    return {
      items,
      repositories: items,
      total: totalCount,
      totalCount,
      pagination: {
        page: currentPage,
        limit: perPage,
        totalCount,
        totalPages,
        hasNextPage: currentPage < totalPages,
        hasPrevPage: currentPage > 1,
      },
    };
  }

  /**
   * Verifies repository on GitHub and returns preview details (cached 5 min with rate-limit fallback)
   */
  async verifyRepositoryInput(repoInput) {
    const { owner, repo } = parseRepoInput(repoInput);
    const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
    const cached = repoVerifyCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const serverToken = env.GITHUB_SERVER_TOKEN || process.env.GITHUB_SERVER_TOKEN || "";

    try {
      const headers = {
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "GitHub-Insight-Campus",
      };
      if (serverToken) {
        headers.Authorization = `Bearer ${serverToken}`;
      }

      const response = await axios.get(`https://api.github.com/repos/${owner}/${repo}`, {
        headers,
        timeout: 7000,
      });

      const d = response.data;
      const preview = {
        exists: true,
        githubRepoId: String(d.id),
        name: d.name,
        fullName: d.full_name,
        owner: {
          login: d.owner?.login || owner,
          id: String(d.owner?.id || "0"),
          avatarUrl: d.owner?.avatar_url || "",
        },
        description: d.description || "",
        htmlUrl: d.html_url,
        defaultBranch: d.default_branch || "main",
        primaryLanguage: d.language || "Unknown",
        stars: d.stargazers_count || 0,
        forks: d.forks_count || 0,
        openIssues: d.open_issues_count || 0,
        isPrivate: Boolean(d.private),
        isFork: Boolean(d.fork),
      };

      if (repoVerifyCache.size >= 300) {
        const oldestKey = repoVerifyCache.keys().next().value;
        if (oldestKey) repoVerifyCache.delete(oldestKey);
      }
      repoVerifyCache.set(cacheKey, {
        data: preview,
        expiresAt: Date.now() + REPO_CACHE_TTL_MS,
      });

      return preview;
    } catch (err) {
      const status = err.response?.status;
      if ((status === 403 || status === 429) && cached?.data) {
        return cached.data;
      }
      if (status === 404) {
        throw new ApiError(404, `Repository '${owner}/${repo}' was not found on GitHub. Verify ownership and visibility.`);
      }
      if (status === 403 || status === 429) {
        throw new ApiError(429, "GitHub API rate limit reached while verifying repository. Please retry shortly.");
      }
      throw new ApiError(status || 502, `GitHub repository verification failed: ${err.message}`);
    }
  }

  /**
   * Tracks a new repository into the campus system
   */
  async trackNewRepository({ repoInput, courseRef = "", studentId = null, requester }) {
    const preview = await this.verifyRepositoryInput(repoInput);

    // If studentId provided or matched, associate
    let resolvedStudentId = studentId;
    if (!resolvedStudentId && preview.owner?.login) {
      const matched = await Student.findOne({ githubUsername: preview.owner.login });
      if (matched) resolvedStudentId = matched._id;
    }

    const repoDoc = {
      githubRepoId: preview.githubRepoId,
      name: preview.name,
      fullName: preview.fullName,
      owner: preview.owner,
      description: preview.description,
      htmlUrl: preview.htmlUrl,
      defaultBranch: preview.defaultBranch,
      primaryLanguage: preview.primaryLanguage,
      stars: preview.stars,
      stargazersCount: preview.stars,
      forks: preview.forks,
      forksCount: preview.forks,
      openIssues: preview.openIssues,
      openIssuesCount: preview.openIssues,
      isPrivate: preview.isPrivate,
      isFork: preview.isFork,
      isTracking: true,
      isTracked: true,
      courseRef: courseRef || "",
      trackedBy: requester?._id || null,
      syncStatus: "syncing",
      lastSyncedAt: new Date(),
    };

    if (resolvedStudentId) {
      repoDoc.studentId = resolvedStudentId;
      repoDoc.student = resolvedStudentId;
    }

    const saved = await Repository.findOneAndUpdate(
      { githubRepoId: preview.githubRepoId },
      { $set: repoDoc },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Queue background synchronization to immediately ingest commits, PRs, issues
    dispatchRepositorySync(saved._id).catch(() => {});

    logger.info(`Tracked repository '${saved.fullName}' by staff ${requester?._id || "system"}`);
    return saved;
  }

  /**
   * Untracks repository from the active cohort view
   */
  async untrackRepository(repoId, requester) {
    const repo = await Repository.findById(repoId);
    if (!repo) {
      throw new ApiError(404, "Repository not found.");
    }

    repo.isTracking = false;
    repo.isTracked = false;
    await repo.save();
    return repo;
  }

  /**
   * Fetches comprehensive repository detail dossier
   */
  async getRepositoryDetails(repoId, requester) {
    const repo = await Repository.findById(repoId)
      .populate("studentId", "fullName rollNumber githubUsername department avatarUrl")
      .populate("trackedBy", "name email role")
      .lean();

    if (!repo) {
      throw new ApiError(404, "Repository not found.");
    }

    if (requester.role === "student" && repo.studentId && !repo.studentId._id.equals(requester._id)) {
      throw new ApiError(403, "Access forbidden: You can only view your own repositories.");
    }

    const [commits, pullRequests, issues, contributorsAggregate] = await Promise.all([
      Commit.find({ repositoryId: repo._id })
        .sort({ committedDate: -1 })
        .limit(20)
        .populate("studentId", "fullName rollNumber githubUsername avatarUrl")
        .lean(),
      PullRequest.find({ repository: repo._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .populate("student", "fullName rollNumber githubUsername avatarUrl")
        .lean(),
      Issue.find({ repository: repo._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .populate("student", "fullName rollNumber githubUsername avatarUrl")
        .lean(),
      Commit.aggregate([
        { $match: { repositoryId: repo._id } },
        {
          $group: {
            _id: "$authorLogin",
            commits: { $sum: 1 },
            additions: { $sum: "$additions" },
            deletions: { $sum: "$deletions" },
          },
        },
        { $sort: { commits: -1 } },
        { $limit: 10 },
      ]),
    ]);

    return {
      repository: repo,
      commits,
      pullRequests,
      issues,
      contributors: contributorsAggregate.map((c) => ({
        authorLogin: c._id || "contributor",
        commits: c.commits,
        additions: c.additions || 0,
        deletions: c.deletions || 0,
        avatarUrl: `https://github.com/${c._id}.png`,
      })),
    };
  }

  /**
   * Fetches single repository by ID with student ownership verification
   */
  async getRepositoryById(repoId, requester) {
    const repository = await Repository.findById(repoId);
    if (!repository) {
      throw new ApiError(404, "Repository not found.");
    }

    if (
      requester.role === "student" &&
      repository.studentId &&
      !repository.studentId.equals(requester._id)
    ) {
      throw new ApiError(403, "Access forbidden: You can only view your own repositories.");
    }

    return repository;
  }

  /**
   * Synchronizes repositories from GitHub for a given student
   */
  async syncRepositories(studentId, options = {}) {
    const githubAccount = await GithubAccount.findOne({
      studentId,
      isActive: true,
    }).select("+accessToken");

    if (!githubAccount) {
      throw new ApiError(
        400,
        "No active GitHub account connected for this student. Connect GitHub first."
      );
    }

    const accessToken = githubAccount.getDecryptedToken();
    if (!accessToken) {
      throw new ApiError(500, "Failed to decrypt GitHub access token.");
    }

    let rawRepos = [];
    if (options.mockRepositories) {
      rawRepos = options.mockRepositories;
    } else {
      rawRepos = await GitHubClient.listUserRepositories(accessToken);
    }

    const savedRepos = [];
    for (const r of rawRepos) {
      const repoDoc = {
        studentId,
        githubAccountId: githubAccount._id,
        githubRepoId: String(r.id),
        name: r.name,
        fullName: r.full_name,
        owner: {
          login: r.owner?.login || githubAccount.username,
          id: String(r.owner?.id || githubAccount.githubId),
          avatarUrl: r.owner?.avatar_url || githubAccount.avatarUrl,
        },
        description: r.description || "",
        htmlUrl: r.html_url,
        defaultBranch: r.default_branch || "main",
        isPrivate: Boolean(r.private),
        isFork: Boolean(r.fork),
        forksCount: r.forks_count || 0,
        stargazersCount: r.stargazers_count || 0,
        watchersCount: r.watchers_count || 0,
        openIssuesCount: r.open_issues_count || 0,
        size: r.size || 0,
        primaryLanguage: r.language || "Unknown",
        topics: Array.isArray(r.topics) ? r.topics : [],
        visibility: r.private ? "private" : "public",
        pushedAt: r.pushed_at ? new Date(r.pushed_at) : null,
        repoCreatedAt: r.created_at ? new Date(r.created_at) : null,
        repoUpdatedAt: r.updated_at ? new Date(r.updated_at) : null,
        syncStatus: "completed",
        lastSyncedAt: new Date(),
      };

      const saved = await Repository.findOneAndUpdate(
        { studentId, githubRepoId: repoDoc.githubRepoId },
        { $set: repoDoc },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      savedRepos.push(saved);
    }

    githubAccount.totalPublicRepos = savedRepos.filter((r) => !r.isPrivate).length;
    githubAccount.totalPrivateRepos = savedRepos.filter((r) => r.isPrivate).length;
    githubAccount.lastSyncedAt = new Date();
    await githubAccount.save();

    logger.info(`Synced ${savedRepos.length} repositories for student ${studentId}`);

    return {
      syncedCount: savedRepos.length,
      repositories: savedRepos,
    };
  }

  /**
   * Toggles tracking on/off for a repository
   */
  async updateTracking(repoId, isTracking, requester) {
    const repository = await this.getRepositoryById(repoId, requester);
    repository.isTracking = Boolean(isTracking);
    repository.isTracked = Boolean(isTracking);
    await repository.save();
    return repository;
  }
}

export const repositoryService = new RepositoryService();
