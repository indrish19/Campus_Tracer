import { GitHubClient } from "./github.client.js";
import { Student } from "../../models/Student.js";
import { Repository } from "../../models/Repository.js";
import { Commit } from "../../models/Commit.js";
import { Contribution } from "../../models/Contribution.js";
import { Technology } from "../../models/Technology.js";
import { Notification } from "../../models/Notification.js";
import { PullRequest } from "../../models/PullRequest.js";
import { Issue } from "../../models/Issue.js";
import { Review } from "../../models/Review.js";
import { ActivityEvent } from "../../models/ActivityEvent.js";
import { Setting } from "../../models/Setting.js";
import { SyncRun } from "../../models/SyncRun.js";
import { rateLimitManager } from "../../services/rateLimitManager.js";
import { env } from "../../config/env.js";
import { logger } from "../../utils/logger.js";

/**
 * Concurrency helper to process items in controlled batches (3 to 5 concurrent jobs)
 */
export async function mapConcurrent(items, concurrency, fn) {
  const results = [];
  for (let i = 0; i < items.length; i += concurrency) {
    const chunk = items.slice(i, i + concurrency);
    const chunkResults = await Promise.all(chunk.map(fn));
    results.push(...chunkResults);
  }
  return results;
}

/**
 * Calculates contribution level from 0 to 4 based on day total
 */
export function calculateContributionLevel(count) {
  if (!count || count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 9) return 3;
  return 4;
}

/**
 * Calculates current streak, longest streak, and active contribution days
 */
export function calculateStreaks(days = []) {
  if (!days || days.length === 0) {
    return { currentStreak: 0, longestStreak: 0, contributionDays: 0 };
  }

  const sortedDays = [...days].sort((a, b) => new Date(a.date) - new Date(b.date));
  let longestStreak = 0;
  let currentRun = 0;
  let contributionDays = 0;

  for (const day of sortedDays) {
    if (day.count > 0) {
      contributionDays++;
      currentRun++;
      if (currentRun > longestStreak) {
        longestStreak = currentRun;
      }
    } else {
      currentRun = 0;
    }
  }

  let currentStreak = 0;
  const todayStr = new Date().toISOString().split("T")[0];
  const yesterdayStr = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split("T")[0];

  for (let i = sortedDays.length - 1; i >= 0; i--) {
    const d = sortedDays[i];
    if (i === sortedDays.length - 1 && d.date !== todayStr && d.date !== yesterdayStr) {
      if (d.count === 0) break;
    }
    if (d.count > 0) {
      currentStreak++;
    } else {
      if (d.date === todayStr) continue;
      break;
    }
  }

  return { currentStreak, longestStreak, contributionDays };
}

/**
 * Step 1: Synchronizes GitHub public profile metrics
 */
export const syncUserProfile = async (student, token, options = {}) => {
  let profile = options.mockProfile;
  if (!profile) {
    try {
      profile = await GitHubClient.fetchUserProfile(token, student.githubUsername);
    } catch (err) {
      logger.warn(`Could not fetch profile for ${student.githubUsername}: ${err.message}`);
    }
  }

  if (profile) {
    student.githubId = profile.githubId || student.githubId;
    if (profile.avatarUrl) student.avatarUrl = profile.avatarUrl;
    if (profile.bio) student.bio = profile.bio;
    if (profile.totalPublicRepos !== undefined) student.publicRepoCount = profile.totalPublicRepos;
    await student.save();
  }
  return profile;
};

/**
 * Step 2: Synchronizes 12 months of contributions via single GraphQL query
 */
export const syncContributions = async (student, token, options = {}) => {
  let data = options.mockContributions;
  if (!data) {
    data = await GitHubClient.fetchContributionsGraphQL(token, student.githubUsername);
  }

  if (!data || !data.days) {
    logger.warn(`No GraphQL contribution calendar found for ${student.githubUsername}`);
    return { totalContributions: 0, currentStreak: 0, longestStreak: 0, contributionDays: 0 };
  }

  const studentId = student._id;

  for (const day of data.days) {
    const level = calculateContributionLevel(day.count);
    await Contribution.findOneAndUpdate(
      { studentId, dateString: day.date },
      {
        $set: {
          student: studentId,
          date: new Date(day.date),
          totalContributions: day.count,
          level,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  const { currentStreak, longestStreak, contributionDays } = calculateStreaks(data.days);

  logger.info(`Synchronized ${data.days.length} daily contribution nodes for student ${studentId}`);
  return {
    totalContributions: data.totalContributions || 0,
    currentStreak,
    longestStreak,
    contributionDays,
  };
};

/**
 * Step 3: Synchronizes repositories (all public if trackAllPublicRepos + specific tracked repos)
 */
export const syncRepositories = async (student, token, options = {}) => {
  let rawRepos = [];
  if (options.mockRepositories) {
    rawRepos = options.mockRepositories;
  } else if (student.trackAllPublicRepos) {
    try {
      rawRepos = await GitHubClient.listPublicUserRepos(token, student.githubUsername);
    } catch (err) {
      logger.warn(`Could not list public repos for ${student.githubUsername}: ${err.message}`);
    }
  }

  const studentId = student._id;
  const savedRepos = [];

  for (const r of rawRepos) {
    const repoDoc = {
      studentId,
      student: studentId,
      githubRepoId: String(r.id || `${student.githubUsername}/${r.name}`),
      name: r.name,
      fullName: r.full_name || `${student.githubUsername}/${r.name}`,
      owner: {
        login: r.owner?.login || student.githubUsername,
        id: String(r.owner?.id || student.githubId || "0"),
        avatarUrl: r.owner?.avatar_url || student.avatarUrl || "",
      },
      description: r.description || "",
      htmlUrl: r.html_url || `https://github.com/${student.githubUsername}/${r.name}`,
      defaultBranch: r.default_branch || "main",
      isPrivate: Boolean(r.private),
      isFork: Boolean(r.fork),
      forksCount: r.forks_count || 0,
      forks: r.forks_count || 0,
      stargazersCount: r.stargazers_count || 0,
      stars: r.stargazers_count || 0,
      watchersCount: r.watchers_count || 0,
      openIssuesCount: r.open_issues_count || 0,
      openIssues: r.open_issues_count || 0,
      size: r.size || 0,
      primaryLanguage: r.language || "Unknown",
      topics: Array.isArray(r.topics) ? r.topics : [],
      visibility: r.private ? "private" : "public",
      isTracking: true,
      isTracked: true,
      pushedAt: r.pushed_at ? new Date(r.pushed_at) : null,
      repoCreatedAt: r.created_at ? new Date(r.created_at) : null,
      repoUpdatedAt: r.updated_at ? new Date(r.updated_at) : null,
    };

    const saved = await Repository.findOneAndUpdate(
      { studentId, fullName: repoDoc.fullName },
      { $set: repoDoc },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    savedRepos.push(saved);
  }

  // Update student trackedRepositories references
  student.trackedRepositories = savedRepos.map((r) => r._id);
  student.publicRepoCount = Math.max(student.publicRepoCount || 0, savedRepos.length);
  await student.save();

  return savedRepos;
};

/**
 * Step 4: Synchronizes languages for tracked repositories & updates Technology skill totals
 */
export const syncLanguages = async (student, token, repositories, options = {}) => {
  const trackedRepos = repositories.filter((r) => r.isTracked || r.isTracking);
  const studentId = student._id;

  await mapConcurrent(trackedRepos, 4, async (repo) => {
    try {
      let languagesMap = options.mockLanguages ? options.mockLanguages[repo.name] : null;
      if (!languagesMap) {
        languagesMap = await GitHubClient.fetchRepositoryLanguages(
          token,
          repo.owner.login,
          repo.name
        );
      }

      if (!languagesMap) return;

      const totalBytes = Object.values(languagesMap).reduce((a, b) => a + b, 0);
      const languagesList = Object.entries(languagesMap).map(([name, bytes]) => ({
        name,
        bytes,
        percentage: totalBytes > 0 ? Math.round((bytes / totalBytes) * 100) : 0,
      }));

      repo.languages = languagesList;
      await repo.save();

      // Upsert Technology skills
      for (const lang of languagesList) {
        let tech = await Technology.findOne({ name: lang.name });
        if (!tech) {
          tech = await Technology.create({
            name: lang.name,
            category: "language",
          });
        }

        const usageIndex = tech.studentUsage.findIndex(
          (u) => u.studentId?.toString() === studentId.toString()
        );

        let proficiency = "beginner";
        if (lang.bytes > 1_000_000) proficiency = "expert";
        else if (lang.bytes > 100_000) proficiency = "advanced";
        else if (lang.bytes > 10_000) proficiency = "intermediate";

        if (usageIndex >= 0) {
          tech.studentUsage[usageIndex].bytesCount += lang.bytes;
          tech.studentUsage[usageIndex].proficiencyLevel = proficiency;
          tech.studentUsage[usageIndex].lastUsedAt = new Date();
          if (!tech.studentUsage[usageIndex].repositoryIds.includes(repo._id)) {
            tech.studentUsage[usageIndex].repositoryIds.push(repo._id);
          }
        } else {
          tech.studentUsage.push({
            studentId,
            repositoryIds: [repo._id],
            bytesCount: lang.bytes,
            commitCount: 0,
            proficiencyLevel: proficiency,
            lastUsedAt: new Date(),
          });
        }
        await tech.save();
      }
    } catch (err) {
      logger.warn(`Language sync notice for repo ${repo.fullName}: ${err.message}`);
    }
  });
};

/**
 * Step 5: Synchronizes commits for repositories with tracking turned ON
 */
export const syncCommits = async (student, token, repositories, options = {}) => {
  const trackedRepos = repositories.filter((r) => r.isTracked || r.isTracking);
  let totalCommitsSynced = 0;
  const studentId = student._id;

  await mapConcurrent(trackedRepos, 3, async (repo) => {
    try {
      let rawCommits = options.mockCommits ? options.mockCommits[repo.name] : null;

      if (!rawCommits) {
        const sinceDate = repo.lastSyncedAt
          ? new Date(new Date(repo.lastSyncedAt).getTime() - 24 * 60 * 60 * 1000).toISOString()
          : new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();

        // 1. First attempt: match by GitHub login
        rawCommits = await GitHubClient.listRepositoryCommits(
          token,
          repo.owner.login,
          repo.name,
          {
            author: student.githubUsername,
            since: sinceDate,
            perPage: 100,
          }
        );

        // 2. Fallback attempt: if 0 commits, query by university email
        if ((!rawCommits || rawCommits.length === 0) && student.universityEmail) {
          rawCommits = await GitHubClient.listRepositoryCommits(
            token,
            repo.owner.login,
            repo.name,
            {
              author: student.universityEmail,
              since: sinceDate,
              perPage: 100,
            }
          );
        }
      }

      if (rawCommits && rawCommits.length > 0) {
        for (const c of rawCommits) {
          const committedDate = new Date(
            c.commit?.author?.date || c.commit?.committer?.date || Date.now()
          );
          const authorLogin = (c.author?.login || student.githubUsername).toLowerCase();
          const authorEmail = (c.commit?.author?.email || student.universityEmail || "").toLowerCase();

          const additions = c.stats?.additions || 0;
          const deletions = c.stats?.deletions || 0;

          const commitDoc = {
            repositoryId: repo._id,
            repository: repo._id,
            studentId,
            student: studentId,
            sha: c.sha,
            message: c.commit?.message || "No commit message",
            author: {
              name: c.commit?.author?.name || c.author?.login || student.fullName,
              email: authorEmail,
              date: committedDate,
              username: authorLogin,
              avatarUrl: c.author?.avatar_url || student.avatarUrl,
            },
            authorLogin,
            authorEmail,
            committedDate,
            url: c.html_url || `https://github.com/${repo.fullName}/commit/${c.sha}`,
            stats: {
              additions,
              deletions,
              total: c.stats?.total || additions + deletions,
            },
            additions,
            deletions,
            branch: repo.defaultBranch || "main",
          };

          const isNew = !(await Commit.exists({ repositoryId: repo._id, sha: c.sha }));

          await Commit.findOneAndUpdate(
            { repositoryId: repo._id, sha: c.sha },
            { $set: commitDoc },
            { upsert: true, new: true, setDefaultsOnInsert: true }
          );

          if (isNew) {
            // Create normalized ActivityEvent for new commits
            await ActivityEvent.create({
              type: "commit",
              student: studentId,
              repository: repo._id,
              refId: c.sha,
              title: `Committed ${c.sha.slice(0, 7)} to ${repo.name}`,
              description: commitDoc.message.slice(0, 200),
              url: commitDoc.url,
              occurredAt: committedDate,
              metadata: {
                branch: commitDoc.branch,
                additions,
                deletions,
              },
            });

            // Update daily Contribution aggregate
            const dateStr = committedDate.toISOString().split("T")[0];
            await Contribution.findOneAndUpdate(
              { studentId, dateString: dateStr },
              {
                $inc: {
                  commitsCount: 1,
                  commitCount: 1,
                  totalContributions: 1,
                  linesAdded: additions,
                  linesDeleted: deletions,
                },
                $set: {
                  student: studentId,
                  date: committedDate,
                },
              },
              { upsert: true, setDefaultsOnInsert: true }
            );
          }

          totalCommitsSynced++;
        }
      }

      repo.commitCount = await Commit.countDocuments({ repositoryId: repo._id });
      repo.lastSyncedAt = new Date();
      repo.syncStatus = "completed";
      await repo.save();
    } catch (err) {
      logger.warn(`Commit sync error for repo ${repo.fullName}: ${err.message}`);
    }
  });

  return totalCommitsSynced;
};

/**
 * Step 6: Synchronizes Pull Requests and Reviews for tracked repositories
 */
export const syncPullRequests = async (student, token, repositories, options = {}) => {
  const trackedRepos = repositories.filter((r) => r.isTracked || r.isTracking);
  let totalPRsSynced = 0;
  let totalReviewsSynced = 0;
  const studentId = student._id;
  const studentLogin = student.githubUsername.toLowerCase();

  await mapConcurrent(trackedRepos, 3, async (repo) => {
    try {
      let rawPRs = options.mockPullRequests ? options.mockPullRequests[repo.name] : null;
      if (!rawPRs) {
        rawPRs = await GitHubClient.listRepositoryPullRequests(
          token,
          repo.owner.login,
          repo.name
        );
      }

      if (rawPRs && rawPRs.length > 0) {
        for (const pr of rawPRs) {
          const authorLogin = (pr.user?.login || "").toLowerCase();
          const isStudentAuthor = authorLogin === studentLogin;

          const createdAt = new Date(pr.created_at);
          const mergedAt = pr.merged_at ? new Date(pr.merged_at) : null;
          const closedAt = pr.closed_at ? new Date(pr.closed_at) : null;
          const merged = Boolean(mergedAt);
          const state = pr.state === "closed" ? "closed" : "open";
          const status = merged ? "merged" : state;

          const isNewPR = !(await PullRequest.exists({ githubId: String(pr.id) }));

          const prDoc = {
            githubId: String(pr.id),
            number: pr.number,
            repository: repo._id,
            student: isStudentAuthor ? studentId : null,
            authorLogin,
            title: pr.title || `PR #${pr.number}`,
            body: (pr.body || "").slice(0, 2000),
            state,
            merged,
            status,
            createdAt,
            mergedAt,
            closedAt,
            additions: pr.additions || 0,
            deletions: pr.deletions || 0,
            changedFiles: pr.changed_files || 0,
            commentsCount: pr.comments || 0,
            reviewCommentsCount: pr.review_comments || 0,
            url: pr.html_url || `https://github.com/${repo.fullName}/pull/${pr.number}`,
            headBranch: pr.head?.ref || "",
            baseBranch: pr.base?.ref || "main",
          };

          const savedPR = await PullRequest.findOneAndUpdate(
            { githubId: String(pr.id) },
            { $set: prDoc },
            { upsert: true, new: true, setDefaultsOnInsert: true }
          );

          if (isStudentAuthor) {
            totalPRsSynced++;
          }

          if (isNewPR && isStudentAuthor) {
            // Activity Event for PR
            await ActivityEvent.create({
              type: "pull_request",
              student: studentId,
              repository: repo._id,
              refId: String(pr.id),
              title: `${merged ? "Merged" : "Opened"} PR #${pr.number}: ${pr.title}`,
              description: prDoc.body.slice(0, 200),
              url: prDoc.url,
              occurredAt: mergedAt || createdAt,
              metadata: {
                number: pr.number,
                status,
                merged,
              },
            });

            // Update daily Contribution
            const dateStr = (mergedAt || createdAt).toISOString().split("T")[0];
            await Contribution.findOneAndUpdate(
              { studentId, dateString: dateStr },
              {
                $inc: {
                  prsCreated: 1,
                  pullRequestCount: 1,
                  totalContributions: 1,
                  prsMerged: merged ? 1 : 0,
                },
                $set: {
                  student: studentId,
                  date: mergedAt || createdAt,
                },
              },
              { upsert: true, setDefaultsOnInsert: true }
            );
          }

          // Fetch reviews for this PR (authenticated or mock only, to preserve unauthenticated rate limits)
          let rawReviews = options.mockReviews ? options.mockReviews[pr.number] : null;
          if (!rawReviews && token) {
            try {
              rawReviews = await GitHubClient.listPullRequestReviews(
                token,
                repo.owner.login,
                repo.name,
                pr.number
              );
            } catch (rErr) {
              logger.warn(`Could not fetch reviews for PR #${pr.number}: ${rErr.message}`);
            }
          }

          if (rawReviews && rawReviews.length > 0) {
            for (const r of rawReviews) {
              const reviewerLogin = (r.user?.login || "").toLowerCase();
              let reviewerStudentId = null;
              if (reviewerLogin === studentLogin) {
                reviewerStudentId = studentId;
                totalReviewsSynced++;
              } else {
                const reviewerStudent = await Student.findOne({ githubUsername: reviewerLogin }).select("_id");
                reviewerStudentId = reviewerStudent?._id || null;
              }

              const isNewReview = !(await Review.exists({ githubId: String(r.id) }));
              const submittedAt = new Date(r.submitted_at || Date.now());

              await Review.findOneAndUpdate(
                { githubId: String(r.id) },
                {
                  $set: {
                    githubId: String(r.id),
                    pullRequest: savedPR._id,
                    repository: repo._id,
                    reviewer: reviewerStudentId,
                    reviewerLogin,
                    state: r.state || "COMMENTED",
                    body: (r.body || "").slice(0, 2000),
                    submittedAt,
                    url: r.html_url || `${prDoc.url}#pullrequestreview-${r.id}`,
                  },
                },
                { upsert: true, new: true, setDefaultsOnInsert: true }
              );

              if (isNewReview && reviewerStudentId) {
                // Activity Event for review
                await ActivityEvent.create({
                  type: "review",
                  student: reviewerStudentId,
                  repository: repo._id,
                  refId: String(r.id),
                  title: `Reviewed PR #${pr.number} (${r.state}) on ${repo.name}`,
                  description: (r.body || "").slice(0, 200),
                  url: r.html_url || prDoc.url,
                  occurredAt: submittedAt,
                  metadata: {
                    state: r.state,
                    pullNumber: pr.number,
                  },
                });

                // Update Contribution reviews count
                const dateStr = submittedAt.toISOString().split("T")[0];
                await Contribution.findOneAndUpdate(
                  { studentId: reviewerStudentId, dateString: dateStr },
                  {
                    $inc: {
                      reviewsDone: 1,
                      reviewCount: 1,
                      totalContributions: 1,
                    },
                    $set: {
                      student: reviewerStudentId,
                      date: submittedAt,
                    },
                  },
                  { upsert: true, setDefaultsOnInsert: true }
                );
              }
            }
          }
        }
      }

      repo.prCount = await PullRequest.countDocuments({ repository: repo._id });
      await repo.save();
    } catch (err) {
      logger.warn(`PR sync error for repo ${repo.fullName}: ${err.message}`);
    }
  });

  return { totalPRs: totalPRsSynced, totalReviews: totalReviewsSynced };
};

/**
 * Step 7: Synchronizes Issues (excluding PRs) for tracked repositories
 */
export const syncIssues = async (student, token, repositories, options = {}) => {
  const trackedRepos = repositories.filter((r) => r.isTracked || r.isTracking);
  let totalIssuesSynced = 0;
  const studentId = student._id;
  const studentLogin = student.githubUsername.toLowerCase();

  await mapConcurrent(trackedRepos, 3, async (repo) => {
    try {
      let rawIssues = options.mockIssues ? options.mockIssues[repo.name] : null;
      if (!rawIssues) {
        rawIssues = await GitHubClient.listRepositoryIssues(
          token,
          repo.owner.login,
          repo.name
        );
      }

      if (rawIssues && rawIssues.length > 0) {
        for (const issue of rawIssues) {
          // Strictly exclude PRs
          if (issue.pull_request) continue;

          const authorLogin = (issue.user?.login || "").toLowerCase();
          const isStudentAuthor = authorLogin === studentLogin;

          const createdAt = new Date(issue.created_at);
          const closedAt = issue.closed_at ? new Date(issue.closed_at) : null;
          const state = issue.state === "closed" ? "closed" : "open";

          const isNewIssue = !(await Issue.exists({ githubId: String(issue.id) }));

          const issueDoc = {
            githubId: String(issue.id),
            number: issue.number,
            repository: repo._id,
            student: isStudentAuthor ? studentId : null,
            authorLogin,
            title: issue.title || `Issue #${issue.number}`,
            body: (issue.body || "").slice(0, 2000),
            state,
            labels: (issue.labels || []).map((l) => (typeof l === "string" ? l : l.name)),
            commentsCount: issue.comments || 0,
            createdAt,
            closedAt,
            url: issue.html_url || `https://github.com/${repo.fullName}/issues/${issue.number}`,
          };

          await Issue.findOneAndUpdate(
            { githubId: String(issue.id) },
            { $set: issueDoc },
            { upsert: true, new: true, setDefaultsOnInsert: true }
          );

          if (isStudentAuthor) {
            totalIssuesSynced++;
          }

          if (isNewIssue && isStudentAuthor) {
            // Activity event for Issue
            await ActivityEvent.create({
              type: "issue",
              student: studentId,
              repository: repo._id,
              refId: String(issue.id),
              title: `${state === "closed" ? "Closed" : "Opened"} Issue #${issue.number}: ${issue.title}`,
              description: issueDoc.body.slice(0, 200),
              url: issueDoc.url,
              occurredAt: createdAt,
              metadata: {
                number: issue.number,
                state,
                labels: issueDoc.labels,
              },
            });

            // Update daily Contribution
            const dateStr = createdAt.toISOString().split("T")[0];
            await Contribution.findOneAndUpdate(
              { studentId, dateString: dateStr },
              {
                $inc: {
                  issuesCreated: 1,
                  issueCount: 1,
                  totalContributions: 1,
                },
                $set: {
                  student: studentId,
                  date: createdAt,
                },
              },
              { upsert: true, setDefaultsOnInsert: true }
            );
          }
        }
      }

      repo.issueCount = await Issue.countDocuments({ repository: repo._id });
      await repo.save();
    } catch (err) {
      logger.warn(`Issue sync error for repo ${repo.fullName}: ${err.message}`);
    }
  });

  return totalIssuesSynced;
};

/**
 * Calculates dynamic student activity score based on live Setting scoring weights
 */
export async function calculateDynamicScore({
  commits = 0,
  pullRequests = 0,
  issues = 0,
  reviews = 0,
  repositories = 0,
  activeDays = 0,
}) {
  const scoringSetting = await Setting.findOne({ key: "scoring_weights" }).lean();
  const weights = scoringSetting?.value || {
    commits: 30,
    pullRequests: 20,
    issues: 10,
    codeReviews: 15,
    repositories: 15,
    activeDays: 10,
  };

  const score = Math.round(
    commits * (weights.commits / 10) +
      pullRequests * (weights.pullRequests / 5) +
      issues * (weights.issues / 5) +
      reviews * (weights.codeReviews / 5) +
      repositories * (weights.repositories / 5) +
      activeDays * (weights.activeDays / 5)
  );

  return { score, weights };
}

/**
 * Orchestrates full end-to-end synchronization for a student
 * Uses server token env.GITHUB_SERVER_TOKEN (public data sync)
 */
export const syncStudentGitHub = async (studentId, options = {}) => {
  logger.info(`Starting public GitHub synchronization pipeline for student: ${studentId}`);
  const startedAt = new Date();

  const student = await Student.findById(studentId);
  if (!student) {
    throw new Error(`Student ${studentId} not found`);
  }

  // Pre-sync Rate limit check
  const rateLimitCheck = await rateLimitManager.checkRateLimit(100);
  if (!rateLimitCheck.canProceed && !options.bypassRateLimit) {
    logger.warn(`Sync delayed for student ${studentId}: Rate limit backoff required (${rateLimitCheck.waitMs}ms)`);
    throw new Error(`GitHub rate limit backoff active. Remaining: ${rateLimitCheck.remaining}. Resets at ${rateLimitCheck.resetAt.toISOString()}`);
  }

  const token = options.token || env.GITHUB_SERVER_TOKEN || process.env.GITHUB_SERVER_TOKEN || "";
  const errors = [];

  try {
    student.syncStatus = "in_progress";
    student.lastSyncTriggeredAt = startedAt;
    await student.save();

    // 1. Sync Profile
    await syncUserProfile(student, token, options);

    // 2. Sync Contributions (12-month GraphQL query)
    const { totalContributions, currentStreak, longestStreak, contributionDays } =
      await syncContributions(student, token, options);

    // 3. Sync Repositories
    const repos = await syncRepositories(student, token, options);

    // 4. Sync Languages & Technologies
    await syncLanguages(student, token, repos, options);

    // 5. Sync Commits
    const commitCount = await syncCommits(student, token, repos, options);

    // 6. Sync PRs and Reviews
    const { totalPRs, totalReviews } = await syncPullRequests(student, token, repos, options);

    // 7. Sync Issues
    const totalIssues = await syncIssues(student, token, repos, options);

    // 8. Compute Dynamic Activity Score using live weights
    const { score: activityScore } = await calculateDynamicScore({
      commits: commitCount,
      pullRequests: totalPRs,
      issues: totalIssues,
      reviews: totalReviews,
      repositories: repos.length,
      activeDays: contributionDays,
    });

    student.syncStatus = "synced";
    student.lastSyncedAt = new Date();
    student.publicRepoCount = Math.max(student.publicRepoCount || 0, repos.length);
    student.totalContributions = totalContributions;
    student.currentStreak = currentStreak;
    student.longestStreak = longestStreak;
    student.activityScore = activityScore;
    await student.save();

    // 9. Snapshot Rate limit after sync run
    const rateLimitSnapshot = await rateLimitManager.getLatestStatus();

    // 10. Record SyncRun telemetry
    const syncRun = await SyncRun.create({
      student: studentId,
      type: options.mode || "incremental",
      startedAt,
      finishedAt: new Date(),
      status: "success",
      counts: {
        commits: commitCount,
        prs: totalPRs,
        issues: totalIssues,
        reviews: totalReviews,
        repos: repos.length,
      },
      errors,
      rateLimitRemainingAtEnd: rateLimitSnapshot.remaining,
    });

    // 11. Notification
    await Notification.create({
      recipientId: studentId,
      type: "sync_completed",
      title: "GitHub Synchronization Complete",
      message: `Successfully synchronized ${repos.length} repositories, ${commitCount} commits, ${totalPRs} PRs, ${totalIssues} issues, and ${totalReviews} reviews.`,
      data: {
        repos: repos.length,
        commits: commitCount,
        prs: totalPRs,
        issues: totalIssues,
        reviews: totalReviews,
        activityScore,
        currentStreak,
      },
      isRead: false,
    });

    logger.info(
      `Full GitHub pipeline completed for student ${studentId}: ${repos.length} repos, ${commitCount} commits, ${totalPRs} PRs, ${totalIssues} issues, score=${activityScore}`
    );

    return {
      success: true,
      studentId,
      syncRunId: syncRun._id,
      repositoriesCount: repos.length,
      commitsCount: commitCount,
      pullRequestsCount: totalPRs,
      issuesCount: totalIssues,
      reviewsCount: totalReviews,
      totalContributions,
      currentStreak,
      longestStreak,
      activityScore,
    };
  } catch (error) {
    student.syncStatus = "failed";
    await student.save();

    errors.push(error.message);

    await SyncRun.create({
      student: studentId,
      type: options.mode || "incremental",
      startedAt,
      finishedAt: new Date(),
      status: "failed",
      counts: { commits: 0, prs: 0, issues: 0, reviews: 0, repos: 0 },
      errors,
      rateLimitRemainingAtEnd: null,
    });

    await Notification.create({
      recipientId: studentId,
      type: "system_announcement",
      title: "GitHub Synchronization Failed",
      message: `Synchronization encountered an issue: ${error.message}`,
      data: { error: error.message },
      priority: "high",
      isRead: false,
    });

    logger.error(`GitHub pipeline failed for student ${studentId}: ${error.message}`);
    throw error;
  }
};

export const initialSync = syncStudentGitHub;
export default syncStudentGitHub;
