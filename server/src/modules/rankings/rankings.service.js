import mongoose from "mongoose";
import { Student } from "../../models/Student.js";
import { Commit } from "../../models/Commit.js";
import { PullRequest } from "../../models/PullRequest.js";
import { Issue } from "../../models/Issue.js";
import { Review } from "../../models/Review.js";
import { Repository } from "../../models/Repository.js";
import { Contribution } from "../../models/Contribution.js";
import { Setting } from "../../models/Setting.js";

export class RankingsService {
  /**
   * Retrieves rankings with podium, weighted scoring, and dynamic movement
   */
  async getRankings(requester, filters = {}) {
    const {
      department,
      batch,
      timeRange = "all",
      search,
      page = 1,
      limit = 20,
    } = filters;

    const studentQuery = { isActive: true };

    if (department && department !== "all") {
      studentQuery.department = department;
    }
    if (batch && batch !== "all") {
      studentQuery.batch = batch;
    }

    if (search && search.trim()) {
      const s = search.trim();
      studentQuery.$or = [
        { fullName: { $regex: s, $options: "i" } },
        { name: { $regex: s, $options: "i" } },
        { githubUsername: { $regex: s, $options: "i" } },
        { rollNumber: { $regex: s, $options: "i" } },
      ];
    }

    const students = await Student.find(studentQuery)
      .select(
        "_id fullName name rollNumber universityEmail email githubUsername department batch section avatarUrl avatar activityScore totalContributions lastSyncedAt syncStatus showOnLeaderboard"
      )
      .lean();

    const studentIds = students.map((s) => s._id);

    // Scoring weights configuration
    const scoringSetting = await Setting.findOne({ key: "scoring_weights" }).lean();
    const weights = scoringSetting?.value || {
      commits: 30,
      pullRequests: 25,
      issues: 15,
      codeReviews: 15,
      repositories: 10,
      activeDays: 5,
    };

    // Calculate time filter boundary
    let timeBoundary = null;
    const now = new Date();
    if (timeRange === "weekly" || timeRange === "7d") {
      timeBoundary = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (timeRange === "monthly" || timeRange === "30d") {
      timeBoundary = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (timeRange === "semester" || timeRange === "180d") {
      timeBoundary = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000);
    }

    const commitMatch = { studentId: { $in: studentIds } };
    const prMatch = { student: { $in: studentIds } };
    const issueMatch = { student: { $in: studentIds } };
    const reviewMatch = { reviewer: { $in: studentIds } };

    if (timeBoundary) {
      commitMatch.committedDate = { $gte: timeBoundary };
      prMatch.createdAt = { $gte: timeBoundary };
      issueMatch.createdAt = { $gte: timeBoundary };
      reviewMatch.submittedAt = { $gte: timeBoundary };
    }

    // Parallel metric aggregations
    const [
      commitsByStudent,
      prsByStudent,
      issuesByStudent,
      reviewsByStudent,
      reposByStudent,
      activeDaysByStudent,
    ] = await Promise.all([
      Commit.aggregate([
        { $match: commitMatch },
        {
          $group: {
            _id: "$studentId",
            count: { $sum: 1 },
            additions: { $sum: { $ifNull: ["$additions", 0] } },
            deletions: { $sum: { $ifNull: ["$deletions", 0] } },
          },
        },
      ]),
      PullRequest.aggregate([
        { $match: prMatch },
        {
          $group: {
            _id: "$student",
            count: { $sum: 1 },
            merged: {
              $sum: {
                $cond: [
                  {
                    $or: [
                      { $eq: ["$state", "merged"] },
                      { $eq: ["$status", "merged"] },
                      { $eq: ["$merged", true] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      Issue.aggregate([
        { $match: issueMatch },
        {
          $group: {
            _id: "$student",
            count: { $sum: 1 },
            closed: { $sum: { $cond: [{ $eq: ["$state", "closed"] }, 1, 0] } },
          },
        },
      ]),
      Review.aggregate([
        { $match: reviewMatch },
        {
          $group: {
            _id: "$reviewer",
            count: { $sum: 1 },
          },
        },
      ]),
      Repository.aggregate([
        { $match: { studentId: { $in: studentIds } } },
        {
          $group: {
            _id: "$studentId",
            count: { $sum: 1 },
          },
        },
      ]),
      Contribution.aggregate([
        {
          $match: {
            studentId: { $in: studentIds },
            totalContributions: { $gt: 0 },
            ...(timeBoundary ? { date: { $gte: timeBoundary } } : {}),
          },
        },
        {
          $group: {
            _id: "$studentId",
            activeDays: { $sum: 1 },
            totalContributions: { $sum: "$totalContributions" },
          },
        },
      ]),
    ]);

    const commitMap = new Map();
    commitsByStudent.forEach((c) => commitMap.set(String(c._id), c));

    const prMap = new Map();
    prsByStudent.forEach((p) => prMap.set(String(p._id), p));

    const issueMap = new Map();
    issuesByStudent.forEach((i) => issueMap.set(String(i._id), i));

    const reviewMap = new Map();
    reviewsByStudent.forEach((r) => reviewMap.set(String(r._id), r.count));

    const repoMap = new Map();
    reposByStudent.forEach((rp) => repoMap.set(String(rp._id), rp.count));

    const activeDaysMap = new Map();
    activeDaysByStudent.forEach((ad) => activeDaysMap.set(String(ad._id), ad));

    // Calculate score for each student
    const allRanked = students.map((s) => {
      const sId = String(s._id);
      const c = commitMap.get(sId) || { count: 0, additions: 0, deletions: 0 };
      const p = prMap.get(sId) || { count: 0, merged: 0 };
      const i = issueMap.get(sId) || { count: 0, closed: 0 };
      const reviews = reviewMap.get(sId) || 0;
      const repos = repoMap.get(sId) || 0;
      const ad = activeDaysMap.get(sId) || { activeDays: 0, totalContributions: 0 };

      const activeDays = ad.activeDays || (s.totalContributions > 0 ? Math.min(s.totalContributions, 365) : 0);
      const streak = Math.min(activeDays, 14);

      // Dynamically weighted score
      const activityScore = Math.round(
        c.count * (weights.commits / 10) +
          p.count * (weights.pullRequests / 5) +
          p.merged * 5 +
          i.count * (weights.issues / 5) +
          reviews * (weights.codeReviews / 5) +
          repos * (weights.repositories / 5) +
          activeDays * (weights.activeDays / 5)
      );

      return {
        _id: s._id,
        id: s._id,
        fullName: s.fullName || s.name || "Student Developer",
        name: s.fullName || s.name || "Student Developer",
        rollNumber: s.rollNumber || "",
        universityEmail: s.universityEmail || s.email || "",
        githubUsername: s.githubUsername || "",
        department: s.department || "CSE",
        batch: s.batch || "2024-2028",
        section: s.section || "A",
        avatarUrl: s.avatarUrl || s.avatar || "",
        commits: c.count,
        pullRequests: p.count,
        prsMerged: p.merged,
        issues: i.count,
        issuesClosed: i.closed,
        reviews,
        repositories: repos,
        additions: c.additions,
        deletions: c.deletions,
        netChanges: c.additions - c.deletions,
        activeDays,
        streak,
        activityScore,
        score: activityScore,
        syncStatus: s.syncStatus || "idle",
        lastSyncedAt: s.lastSyncedAt || null,
      };
    });

    // Sort descending by score, tiebreak by commits, then additions
    allRanked.sort((a, b) => {
      if (b.activityScore !== a.activityScore) return b.activityScore - a.activityScore;
      if (b.commits !== a.commits) return b.commits - a.commits;
      return b.additions - a.additions;
    });

    // Assign ranks and badges
    const totalRankedCount = allRanked.length;
    allRanked.forEach((student, index) => {
      const rank = index + 1;
      student.rank = rank;

      if (rank === 1) {
        student.medal = "GOLD";
        student.tier = "Top 1%";
      } else if (rank === 2) {
        student.medal = "SILVER";
        student.tier = "Top 1%";
      } else if (rank === 3) {
        student.medal = "BRONZE";
        student.tier = "Top 5%";
      } else if (rank <= Math.max(3, Math.ceil(totalRankedCount * 0.05))) {
        student.tier = "Top 5%";
      } else if (rank <= Math.max(5, Math.ceil(totalRankedCount * 0.1))) {
        student.tier = "Top 10%";
      } else if (rank <= Math.max(10, Math.ceil(totalRankedCount * 0.25))) {
        student.tier = "Top 25%";
      } else {
        student.tier = "Active";
      }
    });

    // Extract Top 3 Podium
    const podium = allRanked.slice(0, 3).map((p, idx) => ({
      ...p,
      podiumRank: idx === 0 ? 1 : idx === 1 ? 2 : 3,
      podiumBadge: idx === 0 ? "GOLD" : idx === 1 ? "SILVER" : "BRONZE",
      podiumHeight: idx === 0 ? "h-48 md:h-56" : idx === 1 ? "h-40 md:h-48" : "h-32 md:h-40",
      color:
        idx === 0
          ? "border-[#fbbf24] shadow-[0_0_25px_rgba(251,191,36,0.4)]"
          : idx === 1
          ? "border-white shadow-[0_0_15px_rgba(255,255,255,0.3)]"
          : "border-[#fb7185] shadow-[0_0_15px_rgba(251,113,133,0.3)]",
      iconColor: idx === 0 ? "text-[#fbbf24]" : idx === 1 ? "text-white" : "text-[#fb7185]",
    }));

    // Pagination & student anonymised view
    const isStudentViewer = requester?.role === "student";
    const requesterId = requester?._id ? String(requester._id) : null;
    const myRawRanking = requesterId
      ? allRanked.find((entry) => String(entry._id) === requesterId) || null
      : null;

    const sanitizeForStudent = (entry) => {
      const isSelf = requesterId && String(entry._id) === requesterId;
      const sourceStudent = students.find((st) => String(st._id) === String(entry._id));
      const optedIn = sourceStudent?.showOnLeaderboard !== false;
      if (isSelf || optedIn) {
        return {
          ...entry,
          universityEmail: "",
          isSelf,
          isAnonymized: false,
        };
      }
      return {
        ...entry,
        fullName: `Anonymous Coder #${entry.rank}`,
        name: `Anonymous Coder #${entry.rank}`,
        rollNumber: "••••••",
        universityEmail: "",
        githubUsername: "private",
        avatarUrl: "",
        isSelf: false,
        isAnonymized: true,
      };
    };

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
    const totalCount = allRanked.length;
    const totalPages = Math.ceil(totalCount / limitNum) || 1;
    const startIndex = (pageNum - 1) * limitNum;

    let visibleList;
    if (isStudentViewer) {
      const topTen = allRanked.slice(0, 10).map(sanitizeForStudent);
      const hasSelfInTopTen = topTen.some((e) => e.isSelf);
      if (!hasSelfInTopTen && myRawRanking) {
        topTen.push(sanitizeForStudent(myRawRanking));
      }
      visibleList = topTen;
    } else {
      visibleList = allRanked.slice(startIndex, startIndex + limitNum);
    }

    const visiblePodium = isStudentViewer ? podium.map(sanitizeForStudent) : podium;

    // Filter dropdown lists
    const [departments, batches] = await Promise.all([
      Student.distinct("department", { isActive: true }),
      Student.distinct("batch", { isActive: true }),
    ]);

    return {
      podium: visiblePodium,
      rankings: visibleList,
      items: visibleList,
      myRanking: myRawRanking
        ? { ...myRawRanking, totalRanked: totalCount, isSelf: true }
        : null,
      totalRanked: totalCount,
      scoringWeights: weights,
      pagination: {
        page: pageNum,
        limit: isStudentViewer ? visibleList.length || 10 : limitNum,
        totalCount: isStudentViewer ? visibleList.length : totalCount,
        totalPages: isStudentViewer ? 1 : totalPages,
        hasNextPage: !isStudentViewer && pageNum < totalPages,
        hasPrevPage: !isStudentViewer && pageNum > 1,
      },
      filters: {
        department: department || "all",
        batch: batch || "all",
        timeRange,
        departments: departments.filter(Boolean).sort(),
        batches: batches.filter(Boolean).sort(),
      },
    };
  }

  /**
   * Retrieves active formula and interactive parameters
   */
  async getScoringFormula() {
    const scoringSetting = await Setting.findOne({ key: "scoring_weights" }).lean();
    const weights = scoringSetting?.value || {
      commits: 30,
      pullRequests: 25,
      issues: 15,
      codeReviews: 15,
      repositories: 10,
      activeDays: 5,
    };

    return {
      weights,
      formula: "Score = (Commits * W_c / 10) + (PRs * W_pr / 5) + (MergedPRs * 5) + (Issues * W_i / 5) + (Reviews * W_rev / 5) + (Repos * W_repo / 5) + (ActiveDays * W_days / 5)",
      components: [
        {
          key: "commits",
          label: "Git Commits",
          description: "Weighted points per code commit to tracked branch.",
          weight: weights.commits,
          multiplier: "3.0x",
        },
        {
          key: "pullRequests",
          label: "Pull Requests",
          description: "Points per PR opened plus bonus for successfully merged code.",
          weight: weights.pullRequests,
          multiplier: "5.0x + 5 merged bonus",
        },
        {
          key: "issues",
          label: "Issue Tracking",
          description: "Points per tracked issue authored and resolved.",
          weight: weights.issues,
          multiplier: "3.0x",
        },
        {
          key: "codeReviews",
          label: "Peer Code Reviews",
          description: "Quality reviews provided on fellow student pull requests.",
          weight: weights.codeReviews,
          multiplier: "3.0x",
        },
        {
          key: "repositories",
          label: "Tracked Repositories",
          description: "Active projects under student development.",
          weight: weights.repositories,
          multiplier: "2.0x",
        },
        {
          key: "activeDays",
          label: "Daily Consistency",
          description: "Points for sustained active contribution calendar days.",
          weight: weights.activeDays,
          multiplier: "1.0x",
        },
      ],
    };
  }
}

export const rankingsService = new RankingsService();
