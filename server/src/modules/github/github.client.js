import { Octokit } from "@octokit/rest";
import { throttling } from "@octokit/plugin-throttling";
import { retry } from "@octokit/plugin-retry";
import axios from "axios";
import { githubConfig } from "../../config/github.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";
import { logger } from "../../utils/logger.js";

// Enhanced Octokit with enterprise throttling and retry plugins
const PluggedOctokit = Octokit.plugin(throttling, retry);

// Bounded in-memory ETag + TTL payload cache (survives 304 Not Modified and 403/429 rate limits)
const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const responseCache = new Map();

function setCachedResponse(key, data, etag = null, ttlMs = DEFAULT_CACHE_TTL_MS) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    data,
    etag: etag || responseCache.get(key)?.etag || null,
    expiresAt: Date.now() + ttlMs,
  });
}

function resolveGitHubToken(accessToken) {
  return (accessToken || env.GITHUB_SERVER_TOKEN || process.env.GITHUB_SERVER_TOKEN || "").trim();
}

function isRateLimitError(err) {
  const status = err?.status || err?.response?.status;
  return status === 403 || status === 429;
}

export class GitHubClient {
  /**
   * Instantiates an Octokit client with throttling and retry capabilities
   */
  static getClient(accessToken) {
    const resolvedToken = resolveGitHubToken(accessToken);
    return new PluggedOctokit({
      ...(resolvedToken ? { auth: resolvedToken } : {}),
      userAgent: "GitHub-Insight-Campus/1.0.0",
      throttle: {
        onRateLimit: (retryAfter, options, _octokit, retryCount) => {
          logger.warn(
            `GitHub Rate Limit: ${options.method} ${options.url} hit limit. Retrying after ${retryAfter}s.`
          );
          if (retryCount < 2 && retryAfter <= 30) return true;
          return false;
        },
        onSecondaryRateLimit: (retryAfter, options, _octokit, retryCount) => {
          logger.warn(
            `GitHub Secondary Rate Limit: ${options.method} ${options.url}. Backing off for ${retryAfter}s.`
          );
          if (retryCount < 2 && retryAfter <= 30) return true;
          return false;
        },
      },
      retry: {
        doNotRetry: ["400", "401", "403", "404", "422", "429", 400, 401, 403, 404, 422, 429],
      },
    });
  }

  /**
   * Exchanges an authorization code for an OAuth access token and refresh token
   */
  static async exchangeCodeForToken(code) {
    try {
      const response = await axios.post(
        "https://github.com/login/oauth/access_token",
        {
          client_id: githubConfig.clientId,
          client_secret: githubConfig.clientSecret,
          code,
        },
        {
          headers: { Accept: "application/json" },
        }
      );

      if (response.data.error) {
        throw new ApiError(
          400,
          `GitHub OAuth error: ${
            response.data.error_description || response.data.error
          }`
        );
      }

      return {
        accessToken: response.data.access_token,
        tokenType: response.data.token_type,
        scope: response.data.scope ? response.data.scope.split(",") : [],
        expiresIn: response.data.expires_in || null,
        refreshToken: response.data.refresh_token || null,
        refreshTokenExpiresIn: response.data.refresh_token_expires_in || null,
      };
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        502,
        `GitHub OAuth token exchange failed: ${error.message}`
      );
    }
  }

  /**
   * Retrieves profile details for the authenticated GitHub user
   */
  static async fetchAuthenticatedUser(accessToken) {
    const octokit = this.getClient(accessToken);
    const { data: user } = await octokit.rest.users.getAuthenticated();

    let email = user.email || "";
    if (!email) {
      try {
        const { data: emails } =
          await octokit.rest.users.listEmailsForAuthenticatedUser();
        const primary =
          emails.find((e) => e.primary && e.verified) || emails[0];
        if (primary) email = primary.email;
      } catch {
        // Fallback
      }
    }

    return {
      githubId: String(user.id),
      username: user.login.toLowerCase(),
      displayName: user.name || user.login,
      avatarUrl: user.avatar_url || "",
      profileUrl: user.html_url || "",
      email: email ? email.toLowerCase() : "",
      totalPublicRepos: user.public_repos || 0,
      totalPrivateRepos: user.total_private_repos || 0,
      followersCount: user.followers || 0,
      followingCount: user.following || 0,
      bio: user.bio || "",
      company: user.company || "",
      location: user.location || "",
    };
  }

  /**
   * Fetches 12 months of daily contribution counts via single GraphQL query
   */
  static async fetchContributionsGraphQL(accessToken, username, fromDate, toDate) {
    const resolvedToken = resolveGitHubToken(accessToken);
    const cacheKey = `graphql_contrib:${username.toLowerCase()}`;
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() && !fromDate && !toDate) {
      return cached.data;
    }

    if (!resolvedToken) {
      logger.warn(`Skipping GraphQL contributions query for ${username}: no GitHub token configured.`);
      return cached?.data || null;
    }

    const octokit = this.getClient(resolvedToken);

    const from = fromDate ? new Date(fromDate).toISOString() : new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
    const to = toDate ? new Date(toDate).toISOString() : new Date().toISOString();

    const query = `
      query getContributions($username: String!, $from: DateTime!, $to: DateTime!) {
        user(login: $username) {
          contributionsCollection(from: $from, to: $to) {
            contributionCalendar {
              totalContributions
              weeks {
                contributionDays {
                  date
                  contributionCount
                }
              }
            }
            totalCommitContributions
            totalPullRequestContributions
            totalIssueContributions
            totalPullRequestReviewContributions
          }
        }
      }
    `;

    try {
      const response = await octokit.graphql(query, {
        username,
        from,
        to,
      });

      const collection = response?.user?.contributionsCollection;
      if (!collection) {
        return null;
      }

      const days = [];
      const weeks = collection.contributionCalendar?.weeks || [];
      for (const week of weeks) {
        for (const day of week.contributionDays || []) {
          days.push({
            date: day.date,
            count: day.contributionCount,
          });
        }
      }

      const result = {
        totalContributions: collection.contributionCalendar?.totalContributions || 0,
        totalCommitContributions: collection.totalCommitContributions || 0,
        totalPullRequestContributions: collection.totalPullRequestContributions || 0,
        totalIssueContributions: collection.totalIssueContributions || 0,
        totalPullRequestReviewContributions: collection.totalPullRequestReviewContributions || 0,
        days,
      };
      if (!fromDate && !toDate) {
        setCachedResponse(cacheKey, result);
      }
      return result;
    } catch (err) {
      logger.warn(`GraphQL contributions query note for ${username}: ${err.message}`);
      if (isRateLimitError(err) && cached?.data) {
        return cached.data;
      }
      return null;
    }
  }

  /**
   * Lists repositories for the authenticated user (Public repos by default; private only with App installation)
   */
  static async listUserRepositories(accessToken) {
    const octokit = this.getClient(accessToken);
    const repos = [];
    let page = 1;
    const perPage = 100;

    while (true) {
      const cacheKey = `repos:${page}`;
      const cached = responseCache.get(cacheKey);

      try {
        const { data, headers } = await octokit.rest.repos.listForAuthenticatedUser({
          per_page: perPage,
          page,
          sort: "updated",
          affiliation: "owner,collaborator",
          headers: cached?.etag ? { "if-none-match": cached.etag } : {},
        });

        setCachedResponse(cacheKey, data || [], headers?.etag);

        if (!data || data.length === 0) break;
        repos.push(...data);
        if (data.length < perPage) break;
        page++;
      } catch (err) {
        if (err.status === 304 && cached?.data) {
          setCachedResponse(cacheKey, cached.data, cached.etag);
          repos.push(...cached.data);
          if (cached.data.length < perPage) break;
          page++;
          continue;
        }
        if (isRateLimitError(err) && cached?.data) {
          repos.push(...cached.data);
          break;
        }
        throw err;
      }
    }

    return repos;
  }

  /**
   * Fetches languages breakdown for a repository
   */
  static async fetchRepositoryLanguages(accessToken, owner, repo) {
    const cacheKey = `lang:${owner}/${repo}`;
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const octokit = this.getClient(accessToken);

    try {
      const { data, headers } = await octokit.rest.repos.listLanguages({
        owner,
        repo,
        headers: cached?.etag ? { "if-none-match": cached.etag } : {},
      });

      setCachedResponse(cacheKey, data || {}, headers?.etag, 15 * 60 * 1000);
      return data || {};
    } catch (err) {
      if ((err.status === 304 || isRateLimitError(err)) && cached?.data) {
        setCachedResponse(cacheKey, cached.data, cached.etag, 15 * 60 * 1000);
        return cached.data;
      }
      return {};
    }
  }

  /**
   * Lists commits for a specific repository authored by the student since last sync
   */
  static async listRepositoryCommits(accessToken, owner, repo, options = {}) {
    const octokit = this.getClient(accessToken);
    const commits = [];
    let page = 1;
    const perPage = options.perPage || 100;
    const maxPages = options.maxPages || 5;

    while (page <= maxPages) {
      const params = {
        owner,
        repo,
        per_page: perPage,
        page,
        ...(options.author ? { author: options.author } : {}),
        ...(options.since ? { since: options.since } : {}),
        ...(options.until ? { until: options.until } : {}),
      };

      try {
        const { data } = await octokit.rest.repos.listCommits(params);
        if (!data || data.length === 0) break;
        commits.push(...data);
        if (data.length < perPage) break;
        page++;
      } catch {
        break;
      }
    }

    return commits;
  }

  /**
   * Fetches public profile for any GitHub username (cached for 5 minutes)
   */
  static async fetchUserProfile(accessToken, username) {
    const cacheKey = `profile:${username.toLowerCase()}`;
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const octokit = this.getClient(accessToken);
    try {
      const { data: user, headers } = await octokit.rest.users.getByUsername({
        username,
        headers: cached?.etag ? { "if-none-match": cached.etag } : {},
      });
      const profile = {
        githubId: String(user.id),
        username: user.login.toLowerCase(),
        displayName: user.name || user.login,
        avatarUrl: user.avatar_url || "",
        profileUrl: user.html_url || "",
        email: user.email ? user.email.toLowerCase() : "",
        totalPublicRepos: user.public_repos || 0,
        followersCount: user.followers || 0,
        followingCount: user.following || 0,
        bio: user.bio || "",
        company: user.company || "",
        location: user.location || "",
      };
      setCachedResponse(cacheKey, profile, headers?.etag);
      return profile;
    } catch (err) {
      if ((err.status === 304 || isRateLimitError(err)) && cached?.data) {
        setCachedResponse(cacheKey, cached.data, cached.etag);
        return cached.data;
      }
      throw err;
    }
  }

  /**
   * Lists public repositories for a specific user
   */
  static async listPublicUserRepos(accessToken, username) {
    const fullCacheKey = `public_repos_all:${username.toLowerCase()}`;
    const fullCached = responseCache.get(fullCacheKey);
    if (fullCached && fullCached.expiresAt > Date.now()) {
      return fullCached.data;
    }

    const octokit = this.getClient(accessToken);
    const repos = [];
    let page = 1;
    const perPage = 100;

    while (page <= 5) {
      const cacheKey = `public_repos:${username.toLowerCase()}:${page}`;
      const cached = responseCache.get(cacheKey);

      try {
        const { data, headers } = await octokit.rest.repos.listForUser({
          username,
          type: "public",
          sort: "pushed",
          per_page: perPage,
          page,
          headers: cached?.etag ? { "if-none-match": cached.etag } : {},
        });

        setCachedResponse(cacheKey, data || [], headers?.etag);

        if (!data || data.length === 0) break;
        repos.push(...data);
        if (data.length < perPage) break;
        page++;
      } catch (err) {
        if (err.status === 304 && cached?.data) {
          setCachedResponse(cacheKey, cached.data, cached.etag);
          repos.push(...cached.data);
          if (cached.data.length < perPage) break;
          page++;
          continue;
        }
        if (isRateLimitError(err) && fullCached?.data) {
          return fullCached.data;
        }
        if (isRateLimitError(err) && cached?.data) {
          repos.push(...cached.data);
        }
        break;
      }
    }

    if (repos.length > 0) {
      setCachedResponse(fullCacheKey, repos);
    }
    return repos;
  }

  /**
   * Retrieves pull requests and issues created by author for a repository
   */
  static async fetchRepositoryPullsAndIssues(accessToken, owner, repo, author) {
    const octokit = this.getClient(accessToken);
    let pullRequests = 0;
    let issues = 0;

    try {
      const { data: pulls } = await octokit.rest.pulls.list({
        owner,
        repo,
        state: "all",
        per_page: 50,
      });
      if (pulls) {
        pullRequests = pulls.filter(
          (p) => p.user?.login?.toLowerCase() === author.toLowerCase()
        ).length;
      }
    } catch {
      // ignore
    }

    try {
      const { data: rawIssues } = await octokit.rest.issues.listForRepo({
        owner,
        repo,
        state: "all",
        creator: author,
        per_page: 50,
      });
      if (rawIssues) {
        issues = rawIssues.filter((i) => !i.pull_request).length;
      }
    } catch {
      // ignore
    }

    return { pullRequests, issues };
  }

  /**
   * Retrieves live GitHub API rate limit for core and graphql resources
   */
  static async fetchRateLimit(accessToken) {
    const octokit = this.getClient(accessToken);
    try {
      const { data } = await octokit.rest.rateLimit.get();
      return data;
    } catch (err) {
      logger.warn(`Rate limit query failed: ${err.message}`);
      return null;
    }
  }

  /**
   * Retrieves pull requests for a repository
   */
  static async listRepositoryPullRequests(accessToken, owner, repo, options = {}) {
    const octokit = this.getClient(accessToken);
    try {
      const { data } = await octokit.rest.pulls.list({
        owner,
        repo,
        state: options.state || "all",
        per_page: options.perPage || 100,
        page: options.page || 1,
        sort: "updated",
        direction: "desc",
      });
      return data || [];
    } catch (err) {
      logger.warn(`Could not fetch PRs for ${owner}/${repo}: ${err.message}`);
      return [];
    }
  }

  /**
   * Retrieves code reviews for a pull request
   */
  static async listPullRequestReviews(accessToken, owner, repo, pullNumber) {
    const octokit = this.getClient(accessToken);
    try {
      const { data } = await octokit.rest.pulls.listReviews({
        owner,
        repo,
        pull_number: pullNumber,
        per_page: 50,
      });
      return data || [];
    } catch (err) {
      logger.warn(`Could not fetch reviews for ${owner}/${repo} #${pullNumber}: ${err.message}`);
      return [];
    }
  }

  /**
   * Retrieves issues for a repository (excluding pull requests)
   */
  static async listRepositoryIssues(accessToken, owner, repo, options = {}) {
    const octokit = this.getClient(accessToken);
    try {
      const { data } = await octokit.rest.issues.listForRepo({
        owner,
        repo,
        state: options.state || "all",
        creator: options.creator || undefined,
        per_page: options.perPage || 100,
        page: options.page || 1,
        sort: "updated",
        direction: "desc",
      });
      // GitHub includes pull requests in issues endpoint; filter them out strictly
      return (data || []).filter((issue) => !issue.pull_request);
    } catch (err) {
      logger.warn(`Could not fetch issues for ${owner}/${repo}: ${err.message}`);
      return [];
    }
  }
}
