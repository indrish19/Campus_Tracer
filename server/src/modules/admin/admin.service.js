import bcrypt from "bcryptjs";
import { z } from "zod";
import { Student } from "../../models/Student.js";
import { Staff } from "../../models/Staff.js";
import { Project } from "../../models/Project.js";
import { Milestone } from "../../models/Milestone.js";
import { Repository } from "../../models/Repository.js";
import { Commit } from "../../models/Commit.js";
import { Contribution } from "../../models/Contribution.js";
import { AuditLog } from "../../models/AuditLog.js";
import { PullRequest } from "../../models/PullRequest.js";
import { Issue } from "../../models/Issue.js";
import { Review } from "../../models/Review.js";
import { ActivityEvent } from "../../models/ActivityEvent.js";
import { Setting } from "../../models/Setting.js";
import { SyncRun } from "../../models/SyncRun.js";
import { Technology } from "../../models/Technology.js";
import { rateLimitManager } from "../../services/rateLimitManager.js";
import { ApiError } from "../../utils/ApiError.js";
import { githubService } from "../github/github.service.js";
import { dispatchInitialSync } from "../../queues/github.queue.js";
import { env } from "../../config/env.js";
import { logger } from "../../utils/logger.js";

export class AdminService {
  /**
   * Comprehensive overview dashboard for faculty and department coordinators
   */
  async getFacultyDashboard(department = "CSE") {
    const isAll = !department || department === "all";
    const studentQuery = isAll
      ? { deletedAt: null }
      : { department, deletedAt: null };

    const students = await Student.find(studentQuery)
      .select("_id fullName name rollNumber githubUsername department batch avatarUrl syncStatus lastSyncedAt activityScore currentStreak longestStreak totalContributions")
      .lean();
    const studentIds = students.map((s) => s._id);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const fourteenDaysAgo = new Date();
    fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);

    const repoScope = isAll ? {} : { studentId: { $in: studentIds } };
    const commitScope = isAll ? {} : { studentId: { $in: studentIds } };
    const prScope = isAll ? {} : { student: { $in: studentIds } };
    const issueScope = isAll ? {} : { student: { $in: studentIds } };

    const [
      totalStudents,
      totalFaculty,
      totalProjects,
      totalRepositories,
      totalCommits,
      totalPullRequests,
      totalIssues,
      activeContributors,
      active7d,
      active14d,
      milestoneCounts,
      recentAuditLogs,
      rateLimit,
      latestSyncRun,
      scoringSetting,
      recentActivityEvents,
      trackedRepositoriesList,
    ] = await Promise.all([
      Student.countDocuments(studentQuery),
      Staff.countDocuments(isAll ? {} : { department }),
      Project.countDocuments(isAll ? {} : { department }),
      Repository.countDocuments(repoScope),
      Commit.countDocuments(commitScope),
      PullRequest.countDocuments(prScope),
      Issue.countDocuments(issueScope),
      Commit.distinct("authorLogin", commitScope),
      Contribution.distinct("studentId", {
        ...(isAll ? {} : { studentId: { $in: studentIds } }),
        date: { $gte: sevenDaysAgo },
        totalContributions: { $gt: 0 },
      }),
      Contribution.distinct("studentId", {
        ...(isAll ? {} : { studentId: { $in: studentIds } }),
        date: { $gte: fourteenDaysAgo },
        totalContributions: { $gt: 0 },
      }),
      Milestone.aggregate([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
      ]),
      AuditLog.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .populate("actorId", "name email role")
        .lean(),
      rateLimitManager.getLatestStatus(),
      SyncRun.findOne()
        .sort({ startedAt: -1 })
        .populate("student", "fullName rollNumber githubUsername")
        .populate("repository", "name fullName")
        .lean(),
      Setting.findOne({ key: "scoring_weights" }).lean(),
      ActivityEvent.find(isAll ? {} : { student: { $in: studentIds } })
        .sort({ occurredAt: -1 })
        .limit(10)
        .populate("student", "fullName githubUsername avatarUrl rollNumber department")
        .populate("repository", "name fullName htmlUrl")
        .lean(),
      Repository.find(repoScope)
        .sort({ updatedAt: -1, commitCount: -1 })
        .limit(10)
        .lean(),
    ]);

    const active7Count = active7d.length;
    const inactive7Count = Math.max(0, totalStudents - active7Count);
    const inactive14Count = Math.max(0, totalStudents - active14d.length);

    const milestoneStatusMap = {
      pending: 0,
      in_progress: 0,
      completed: 0,
      overdue: 0,
    };
    milestoneCounts.forEach((m) => {
      milestoneStatusMap[m._id] = m.count;
    });

    // Scoring weights
    const weights = scoringSetting?.value || {
      commits: 30,
      pullRequests: 20,
      issues: 10,
      codeReviews: 15,
      repositories: 15,
      activeDays: 10,
    };

    // Calculate real metrics per student for ranking
    const studentMetricsMap = new Map();
    for (const s of students) {
      studentMetricsMap.set(String(s._id), {
        commits: 0,
        prs: 0,
        issues: 0,
        reviews: 0,
        repos: 0,
      });
    }

    const [commitsByStudent, prsByStudent, issuesByStudent, reviewsByStudent, reposByStudent] = await Promise.all([
      Commit.aggregate([
        { $match: isAll ? {} : { studentId: { $in: studentIds } } },
        { $group: { _id: "$studentId", count: { $sum: 1 } } },
      ]),
      PullRequest.aggregate([
        { $match: isAll ? { student: { $ne: null } } : { student: { $in: studentIds } } },
        { $group: { _id: "$student", count: { $sum: 1 } } },
      ]),
      Issue.aggregate([
        { $match: isAll ? { student: { $ne: null } } : { student: { $in: studentIds } } },
        { $group: { _id: "$student", count: { $sum: 1 } } },
      ]),
      Review.aggregate([
        { $match: isAll ? { reviewer: { $ne: null } } : { reviewer: { $in: studentIds } } },
        { $group: { _id: "$reviewer", count: { $sum: 1 } } },
      ]),
      Repository.aggregate([
        { $match: isAll ? {} : { studentId: { $in: studentIds } } },
        { $group: { _id: "$studentId", count: { $sum: 1 } } },
      ]),
    ]);

    commitsByStudent.forEach((c) => {
      const entry = studentMetricsMap.get(String(c._id));
      if (entry) entry.commits = c.count;
    });
    prsByStudent.forEach((p) => {
      const entry = studentMetricsMap.get(String(p._id));
      if (entry) entry.prs = p.count;
    });
    issuesByStudent.forEach((i) => {
      const entry = studentMetricsMap.get(String(i._id));
      if (entry) entry.issues = i.count;
    });
    reviewsByStudent.forEach((r) => {
      const entry = studentMetricsMap.get(String(r._id));
      if (entry) entry.reviews = r.count;
    });
    reposByStudent.forEach((rp) => {
      const entry = studentMetricsMap.get(String(rp._id));
      if (entry) entry.repos = rp.count;
    });

    const rankedStudents = students
      .map((s) => {
        const m = studentMetricsMap.get(String(s._id)) || {
          commits: 0,
          prs: 0,
          issues: 0,
          reviews: 0,
          repos: 0,
        };
        const activeDays = Math.max(0, Math.min(365, s.totalContributions || 0));
        // Compute dynamic score
        const computedScore =
          s.activityScore && s.activityScore > 0
            ? s.activityScore
            : Math.round(
                m.commits * (weights.commits / 10) +
                  m.prs * (weights.pullRequests / 5) +
                  m.issues * (weights.issues / 5) +
                  m.reviews * (weights.codeReviews / 5) +
                  m.repos * (weights.repositories / 5) +
                  activeDays * (weights.activeDays / 5)
              );

        return {
          id: s._id,
          fullName: s.fullName || s.name,
          rollNumber: s.rollNumber,
          githubUsername: s.githubUsername,
          department: s.department,
          batch: s.batch,
          avatarUrl: s.avatarUrl,
          commits: m.commits,
          pullRequests: m.prs,
          issues: m.issues,
          reviews: m.reviews,
          repositories: m.repos,
          activeDays,
          activityScore: computedScore,
          syncStatus: s.syncStatus || "idle",
          lastSyncedAt: s.lastSyncedAt || null,
        };
      })
      .sort((a, b) => b.activityScore - a.activityScore || b.commits - a.commits)
      .map((s, idx) => ({ ...s, rank: idx + 1 }));

    // Top Student Worked Example for the Scoring Formula Modal
    let topStudentExample = null;
    if (rankedStudents.length > 0) {
      const top = rankedStudents[0];
      const commitPts = Math.round(top.commits * (weights.commits / 10));
      const prPts = Math.round(top.pullRequests * (weights.pullRequests / 5));
      const issuePts = Math.round(top.issues * (weights.issues / 5));
      const reviewPts = Math.round(top.reviews * (weights.codeReviews / 5));
      const repoPts = Math.round(top.repositories * (weights.repositories / 5));
      const activePts = Math.round(top.activeDays * (weights.activeDays / 5));

      topStudentExample = {
        student: {
          fullName: top.fullName,
          githubUsername: top.githubUsername,
          rollNumber: top.rollNumber,
          department: top.department,
        },
        rawMetrics: {
          commits: top.commits,
          pullRequests: top.pullRequests,
          issues: top.issues,
          codeReviews: top.reviews,
          repositories: top.repositories,
          activeDays: top.activeDays,
        },
        pointsBreakdown: {
          commits: commitPts,
          pullRequests: prPts,
          issues: issuePts,
          codeReviews: reviewPts,
          repositories: repoPts,
          activeDays: activePts,
        },
        totalScore: commitPts + prPts + issuePts + reviewPts + repoPts + activePts,
      };
    }

    const trackedStudentsCount = students.filter(
      (s) => s.syncStatus === "synced"
    ).length;
    const nextSyncMinutes = Math.max(1, 60 - new Date().getMinutes());

    return {
      department: isAll ? "All Departments" : department,
      // 6 Core KPIs
      kpis: {
        students: totalStudents,
        repositories: totalRepositories,
        commits: totalCommits,
        pullRequests: totalPullRequests,
        issues: totalIssues,
        contributors: activeContributors.length || totalStudents,
      },
      // GitHub API Rate Limit Telemetry
      rateLimit,
      // Data Synchronization Telemetry
      syncTelemetry: {
        liveStatus: latestSyncRun?.status === "running" ? "Syncing..." : "Live Sync",
        lastSyncedAt: latestSyncRun?.finishedAt || latestSyncRun?.startedAt || new Date(),
        trackedStudents: trackedStudentsCount,
        totalStudents,
        nextScheduledSyncMinutes: nextSyncMinutes,
        latestRun: latestSyncRun,
      },
      // Scoring weights and worked example
      scoring: {
        formula:
          "Score = (Commits × W_c / 10) + (PRs × W_pr / 5) + (Issues × W_i / 5) + (Reviews × W_r / 5) + (Repos × W_repo / 5) + (ActiveDays × W_days / 5)",
        weights,
        workedExample: topStudentExample,
      },
      // Recent Activity Stream
      recentActivity: recentActivityEvents,
      // Tracked Repositories list for Dashboard table
      trackedRepositories: trackedRepositoriesList,
      // Student Leaderboard & Rankings
      rankings: rankedStudents,
      // Legacy compatibility fields
      metrics: {
        totalStudents,
        totalFaculty,
        totalProjects,
        totalRepositories,
        totalCommits,
        totalPullRequests,
        totalIssues,
        totalContributors: activeContributors.length || totalStudents,
      },
      studentActivity: {
        activeLast7Days: active7Count,
        inactiveOver7Days: inactive7Count,
        inactiveOver14Days: inactive14Count,
        participationRate:
          totalStudents > 0
            ? Math.round((active7Count / totalStudents) * 100)
            : 0,
      },
      milestoneHealth: milestoneStatusMap,
      recentAuditLogs,
    };
  }

  /**
   * Paginated student management list with search and filters
   */
  async getStudents({
    department,
    batch,
    section,
    role,
    search,
    status,
    page = 1,
    limit = 10,
  }) {
    const query = {};

    if (department && department !== "all") query.department = department;
    if (batch && batch !== "all") query.batch = batch;
    if (section && section !== "all") query.section = section.toUpperCase();
    if (role && role !== "all") query.role = role;

    if (status && status !== "all") {
      if (status === "active") {
        query.status = "active";
        query.isDeleted = { $ne: true };
        query.deletedAt = null;
      } else if (status === "pending") {
        query.status = "pending";
        query.isDeleted = { $ne: true };
        query.deletedAt = null;
      } else if (status === "suspended") {
        query.$or = [{ status: "suspended" }, { status: "inactive" }, { isActive: false }];
      } else if (status === "inactive") {
        query.$or = [{ status: "inactive" }, { status: "suspended" }, { isDeleted: true }];
      }
    } else {
      query.isDeleted = { $ne: true };
      query.deletedAt = null;
    }

    if (search && search.trim()) {
      const s = search.trim();
      query.$or = [
        { fullName: { $regex: s, $options: "i" } },
        { name: { $regex: s, $options: "i" } },
        { universityEmail: { $regex: s, $options: "i" } },
        { email: { $regex: s, $options: "i" } },
        { rollNumber: { $regex: s, $options: "i" } },
        { githubUsername: { $regex: s, $options: "i" } },
      ];
    }

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const perPage = Math.max(1, Math.min(100, parseInt(limit, 10) || 10));
    const skip = (currentPage - 1) * perPage;

    const [students, totalCount] = await Promise.all([
      Student.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(perPage)
        .lean(),
      Student.countDocuments(query),
    ]);

    const totalPages = Math.ceil(totalCount / perPage) || 1;

    return {
      students,
      items: students,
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
   * Updates student role and writes an immutable AuditLog entry
   */
  async updateStudentRole(studentId, newRole, actor, reqMeta = {}) {
    const validRoles = ["student", "faculty", "coordinator", "admin"];
    if (!validRoles.includes(newRole)) {
      throw new ApiError(400, `Invalid role: ${newRole}`);
    }

    const student = await Student.findById(studentId);
    if (!student) {
      throw new ApiError(404, "Student not found.");
    }

    const previousRole = student.role;
    student.role = newRole;
    await student.save();

    // Sensitive Admin Action: Record AuditLog
    await AuditLog.create({
      actorId: actor._id,
      actorRole: actor.role,
      action: "STUDENT_ROLE_UPDATE",
      targetType: "Student",
      targetId: studentId,
      details: {
        studentEmail: student.email,
        studentName: student.name,
        previousRole,
        newRole,
      },
      ipAddress: reqMeta.ip || "",
      userAgent: reqMeta.userAgent || "",
    });

    return {
      student,
      message: `Role for ${student.name} updated from ${previousRole} to ${newRole}`,
    };
  }

  /**
   * Activates or deactivates student account with AuditLog
   */
  async updateStudentStatus(studentId, isActive, actor, reqMeta = {}) {
    const student = await Student.findById(studentId);
    if (!student) {
      throw new ApiError(404, "Student not found.");
    }

    const previousStatus = student.isActive;
    student.isActive = Boolean(isActive);
    await student.save();

    // Sensitive Admin Action: Record AuditLog
    await AuditLog.create({
      actorId: actor._id,
      actorRole: actor.role,
      action: "STUDENT_STATUS_UPDATE",
      targetType: "Student",
      targetId: studentId,
      details: {
        studentEmail: student.email,
        previousStatus,
        newStatus: student.isActive,
      },
      ipAddress: reqMeta.ip || "",
      userAgent: reqMeta.userAgent || "",
    });

    return {
      student,
      message: `Student account ${student.isActive ? "activated" : "deactivated"}`,
    };
  }

  /**
   * Retrieves paginated audit logs
   */
  async getAuditLogs({ action, actorId, targetType, page = 1, limit = 20 }) {
    const query = {};
    if (action) query.action = action;
    if (actorId) query.actorId = actorId;
    if (targetType) query.targetType = targetType;

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const perPage = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
    const skip = (currentPage - 1) * perPage;

    const [logs, totalCount] = await Promise.all([
      AuditLog.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(perPage)
        .populate("actorId", "name email role")
        .lean(),
      AuditLog.countDocuments(query),
    ]);

    const totalPages = Math.ceil(totalCount / perPage) || 1;

    return {
      logs,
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
   * Retrieves paginated list of students with no contributions in N days
   */
  async getInactiveStudents({ department = "CSE", days = 14, page = 1, limit = 20 }) {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - parseInt(days, 10));

    const studentQuery = { role: "student", isActive: true };
    if (department && department !== "all") studentQuery.department = department;

    // Students with recent activity
    const activeStudentIds = await Contribution.distinct("studentId", {
      date: { $gte: cutoffDate },
      totalContributions: { $gt: 0 },
    });

    const inactiveFilter = {
      ...studentQuery,
      _id: { $nin: activeStudentIds },
    };

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const perPage = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
    const skip = (currentPage - 1) * perPage;

    const [inactiveStudents, totalCount] = await Promise.all([
      Student.find(inactiveFilter)
        .select("name email rollNumber department batch section avatar lastActiveAt")
        .sort({ lastActiveAt: 1, name: 1 })
        .skip(skip)
        .limit(perPage)
        .lean(),
      Student.countDocuments(inactiveFilter),
    ]);

    return {
      inactiveStudents: inactiveStudents.map((s) => ({
        id: s._id,
        name: s.name,
        email: s.email,
        rollNumber: s.rollNumber,
        department: s.department,
        batch: s.batch,
        section: s.section,
        daysInactive: parseInt(days, 10),
      })),
      pagination: {
        page: currentPage,
        limit: perPage,
        totalCount,
        totalPages: Math.ceil(totalCount / perPage) || 1,
      },
    };
  }

  /**
   * Admin creates a faculty account with a temporary password and mustChangePassword=true
   */
  async createFaculty({ name, email, username, tempPassword, department }, adminUser, reqMeta = {}) {
    const FacultySchema = z.object({
      name: z.string().min(2, "Name must be at least 2 characters").max(100).trim(),
      email: z.string().email("Invalid email format").trim().toLowerCase(),
      username: z
        .string()
        .min(3, "Username must be at least 3 characters")
        .max(38)
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9_-]+$/, "Username can only contain alphanumeric characters, underscores and hyphens"),
      tempPassword: z
        .string()
        .min(8, "Temporary password must be at least 8 characters long"),
      department: z.string().optional().default("General"),
    });

    const parsed = FacultySchema.parse({ name, email, username, tempPassword, department });

    // Check duplicate username or email in Staff
    const existingStaff = await Staff.findOne({
      $or: [{ username: parsed.username }, { email: parsed.email }],
    });

    if (existingStaff) {
      throw new ApiError(
        409,
        `Staff account with username '${parsed.username}' or email '${parsed.email}' already exists.`
      );
    }

    const hashedPassword = await bcrypt.hash(parsed.tempPassword, 12);

    const faculty = await Staff.create({
      name: parsed.name,
      email: parsed.email,
      username: parsed.username,
      password: hashedPassword,
      role: "faculty",
      department: parsed.department || "General",
      mustChangePassword: true,
      failedLoginAttempts: 0,
      lockUntil: null,
      isActive: true,
    });

    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: "FACULTY_ACCOUNT_CREATED",
        targetType: "Staff",
        targetId: faculty._id.toString(),
        details: {
          name: faculty.name,
          username: faculty.username,
          email: faculty.email,
          department: faculty.department,
        },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) { }

    return faculty.toJSON();
  }

  /**
   * Admin registers a new student with strict validation, duplicate checks,
   * GitHub server verification, audit logging, and initial sync enqueue.
   */
  async registerStudent(data, adminUser, reqMeta = {}) {
    const domainsSetting = await Setting.findOne({ key: "allowed_email_domains" }).lean();
    const allowedDomains =
      Array.isArray(domainsSetting?.value?.domains) && domainsSetting.value.domains.length > 0
        ? domainsSetting.value.domains.map((d) => String(d).trim().toLowerCase()).filter(Boolean)
        : env.ALLOWED_EMAIL_DOMAINS;

    // 1. Zod validation (supports Zod v4 issues)
    const RegisterStudentSchema = z
      .object({
        rollNumber: z
          .string({ required_error: "Roll number is required" })
          .trim()
          .toUpperCase()
          .refine(
            (val) => {
              const regex = new RegExp(
                env.ROLL_NUMBER_REGEX || "^([0-9]{2}[0-9A-Z]{8}|[0-9]{2}[A-Z]{2}[0-9]{3})$",
                "i"
              );
              return regex.test(val);
            },
            {
              message: `Roll number must match institution format (e.g. 24341A05C3 or 24CS001)`,
            }
          ),
        fullName: z
          .string({ required_error: "Full name is required" })
          .trim()
          .min(2, "Full name must be at least 2 characters")
          .max(100, "Full name cannot exceed 100 characters"),
        universityEmail: z
          .string({ required_error: "University email is required" })
          .trim()
          .toLowerCase()
          .email("Please provide a valid email address")
          .refine(
            (val) => {
              const domain = val.split("@")[1];
              return allowedDomains.includes(domain);
            },
            {
              message: `Email domain must be one of: ${allowedDomains.join(", ")}`,
            }
          ),
        department: z.enum(
          ["CSE", "ECE", "EEE", "MECH", "CIVIL", "IT", "AIDS", "CSBS"],
          {
            errorMap: () => ({
              message: "Department must be one of CSE, ECE, EEE, MECH, CIVIL, IT, AIDS, CSBS",
            }),
          }
        ),
        batch: z
          .string({ required_error: "Batch is required" })
          .trim()
          .regex(
            /^\d{4}-\d{4}$/,
            "Batch must be in YYYY-YYYY format (e.g. 2024-2028)"
          ),
        githubUsername: z
          .string({ required_error: "GitHub username is required" })
          .trim()
          .toLowerCase()
          .regex(
            /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i,
            "Invalid GitHub username format"
          ),
        trackAllPublicRepos: z.boolean().optional().default(true),
        trackedRepositories: z.array(z.string()).optional().default([]),
        syncOnRegister: z.boolean().optional().default(true),
      });

    const parsed = RegisterStudentSchema.parse(data);

    // 2. Check for duplicate rollNumber, email, or githubUsername
    const existingStudent = await Student.findOne({
      $or: [
        { rollNumber: parsed.rollNumber },
        { universityEmail: parsed.universityEmail },
        { email: parsed.universityEmail },
        { githubUsername: parsed.githubUsername },
      ],
    });

    if (existingStudent) {
      if (existingStudent.rollNumber === parsed.rollNumber) {
        throw new ApiError(
          409,
          `Student with Roll Number '${parsed.rollNumber}' already exists.`
        );
      }
      if (
        existingStudent.universityEmail === parsed.universityEmail ||
        existingStudent.email === parsed.universityEmail
      ) {
        throw new ApiError(
          409,
          `Student with Email '${parsed.universityEmail}' already exists.`
        );
      }
      if (existingStudent.githubUsername === parsed.githubUsername) {
        throw new ApiError(
          409,
          `GitHub username '${parsed.githubUsername}' is already assigned to another student.`
        );
      }
      throw new ApiError(409, "A student with these details already exists.");
    }

    // 3. Verify GitHub username on GitHub server-side at submit time
    let githubProfile;
    try {
      githubProfile = await githubService.verifyUser(parsed.githubUsername);
    } catch (err) {
      if (err.statusCode === 404) {
        throw new ApiError(
          400,
          `GitHub username '${parsed.githubUsername}' does not exist on GitHub.`
        );
      }
      throw err;
    }

    // 4. Validate and normalize trackedRepositories
    const normalizedRepos = [];
    if (parsed.trackedRepositories && parsed.trackedRepositories.length > 0) {
      for (const repoStr of parsed.trackedRepositories) {
        let clean = repoStr.trim();
        clean = clean.replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
        if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(clean)) {
          throw new ApiError(
            400,
            `Tracked repository '${repoStr}' must be a valid 'owner/repo' or GitHub repository URL.`
          );
        }
        normalizedRepos.push(clean);
      }
    }

    // 5. Create student
    let student;
    try {
      student = await Student.create({
        rollNumber: parsed.rollNumber,
        fullName: parsed.fullName,
        name: parsed.fullName,
        universityEmail: parsed.universityEmail,
        email: parsed.universityEmail,
        department: parsed.department,
        batch: parsed.batch,
        githubUsername: parsed.githubUsername,
        githubId: githubProfile.id,
        avatarUrl: githubProfile.avatarUrl,
        avatar: githubProfile.avatarUrl,
        bio: githubProfile.bio,
        publicRepoCount: githubProfile.publicRepos,
        trackAllPublicRepos: parsed.trackAllPublicRepos,
        status: "active",
        isActive: true,
        role: "student",
        registeredBy: adminUser._id,
        registeredAt: new Date(),
        syncStatus: "pending",
      });
    } catch (err) {
      if (err.code === 11000) {
        const field = Object.keys(err.keyPattern || {})[0] || "field";
        throw new ApiError(
          409,
          `Duplicate value for ${field}: a student with this ${field} already exists.`
        );
      }
      throw err;
    }

    // 6. Write AuditLog
    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: "STUDENT_REGISTERED",
        targetType: "Student",
        targetId: student._id.toString(),
        details: {
          rollNumber: student.rollNumber,
          universityEmail: student.universityEmail,
          githubUsername: student.githubUsername,
          department: student.department,
          batch: student.batch,
          trackAllPublicRepos: parsed.trackAllPublicRepos,
          syncOnRegister: parsed.syncOnRegister,
        },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) { }

    // 7. Enqueue initial sync if syncOnRegister is true
    if (parsed.syncOnRegister) {
      dispatchInitialSync(student._id).catch((err) =>
        logger.warn(`Initial sync enqueue notice: ${err.message}`)
      );
    }

    return student.toJSON();
  }

  /**
   * Retrieves rich single student details for Admin Profile Drawer
   */
  async getStudentById(id) {
    const student = await Student.findById(id).lean();
    if (!student) {
      throw new ApiError(404, "Student not found");
    }

    const [
      repositories,
      recentCommits,
      recentPRs,
      recentIssues,
      contributions,
      technologies,
      reviewsCount,
      scoringSetting,
    ] = await Promise.all([
      Repository.find({ studentId: student._id }).sort({ pushedAt: -1, stargazersCount: -1 }).lean(),
      Commit.find({ studentId: student._id }).sort({ committedDate: -1 }).limit(15).populate("repositoryId", "name fullName").lean(),
      PullRequest.find({ student: student._id }).sort({ createdAt: -1 }).limit(10).lean(),
      Issue.find({ student: student._id }).sort({ createdAt: -1 }).limit(10).lean(),
      Contribution.find({ studentId: student._id }).sort({ date: -1 }).limit(90).lean(),
      Technology.find({ studentId: student._id }).sort({ percentage: -1 }).lean(),
      Review.countDocuments({ reviewer: student._id }),
      Setting.findOne({ key: "scoring_weights" }).lean(),
    ]);

    const weights = scoringSetting?.value || {
      commits: 30,
      pullRequests: 20,
      issues: 10,
      codeReviews: 15,
      repositories: 15,
      activeDays: 10,
    };

    const totalCommits = await Commit.countDocuments({ studentId: student._id });
    const totalPRs = await PullRequest.countDocuments({ student: student._id });
    const totalIssues = await Issue.countDocuments({ student: student._id });
    const activeDays = contributions.filter((c) => c.totalContributions > 0).length;

    const scoreBreakdown = {
      commits: Math.round(totalCommits * ((weights.commits || 30) / 10)),
      pullRequests: Math.round(totalPRs * ((weights.pullRequests || 20) / 5)),
      issues: Math.round(totalIssues * ((weights.issues || 10) / 5)),
      codeReviews: Math.round(reviewsCount * ((weights.codeReviews || 15) / 5)),
      repositories: Math.round(repositories.length * ((weights.repositories || 15) / 5)),
      activeDays: Math.round(activeDays * ((weights.activeDays || 10) / 5)),
      total: student.activityScore || 0,
      weights,
    };

    return {
      ...student,
      repositories,
      commits: recentCommits,
      pullRequests: recentPRs,
      issues: recentIssues,
      contributions: [...contributions].reverse(),
      technologies,
      counts: {
        repositories: repositories.length,
        commits: totalCommits,
        pullRequests: totalPRs,
        issues: totalIssues,
        reviews: reviewsCount,
        activeDays,
      },
      scoreBreakdown,
      facultyNotes: student.facultyNotes || [],
    };
  }

  /**
   * Approves a pending self-registered student and starts sync
   */
  async approveStudent(studentId, adminUser, reqMeta = {}) {
    const student = await Student.findById(studentId);
    if (!student || student.deletedAt) {
      throw new ApiError(404, "Student not found");
    }
    student.status = "active";
    student.isActive = true;
    await student.save();

    dispatchInitialSync(student._id, { mode: "initial" }).catch((err) =>
      logger.warn(`Approve sync dispatch notice: ${err.message}`)
    );

    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: "STUDENT_APPROVED",
        targetType: "Student",
        targetId: student._id.toString(),
        details: { rollNumber: student.rollNumber, githubUsername: student.githubUsername },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return student.toJSON();
  }

  /**
   * Bulk admin actions on selected student IDs: suspend, reactivate, approve, sync, remove
   */
  async bulkStudentAction({ ids = [], action }, adminUser, reqMeta = {}) {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new ApiError(400, "Select at least one student.");
    }
    const validActions = ["suspend", "reactivate", "approve", "sync", "remove"];
    if (!validActions.includes(action)) {
      throw new ApiError(400, `Unsupported bulk action: ${action}`);
    }

    let affected = 0;
    if (action === "suspend") {
      const res = await Student.updateMany(
        { _id: { $in: ids }, deletedAt: null },
        { $set: { status: "suspended", isActive: false } }
      );
      affected = res.modifiedCount || 0;
    } else if (action === "reactivate" || action === "approve") {
      const res = await Student.updateMany(
        { _id: { $in: ids }, deletedAt: null },
        { $set: { status: "active", isActive: true } }
      );
      affected = res.modifiedCount || 0;
    } else if (action === "remove") {
      const res = await Student.updateMany(
        { _id: { $in: ids } },
        { $set: { status: "inactive", isActive: false, isDeleted: true, deletedAt: new Date() } }
      );
      affected = res.modifiedCount || 0;
    } else if (action === "sync") {
      for (const id of ids.slice(0, 20)) {
        await dispatchInitialSync(id, { mode: "manual" }).catch(() => {});
        affected++;
      }
    }

    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: `STUDENT_BULK_${action.toUpperCase()}`,
        targetType: "Student",
        targetId: "bulk",
        details: { idsCount: ids.length, affected, action },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return { action, requested: ids.length, affected };
  }

  /**
   * Adds a faculty mentor note onto a student's profile
   */
  async addStudentNote(studentId, noteText, staffUser, reqMeta = {}) {
    const cleanNote = String(noteText || "").trim();
    if (!cleanNote) {
      throw new ApiError(400, "Note text cannot be empty.");
    }
    const student = await Student.findById(studentId);
    if (!student || student.deletedAt) {
      throw new ApiError(404, "Student not found.");
    }

    student.facultyNotes = student.facultyNotes || [];
    student.facultyNotes.unshift({
      authorId: staffUser._id,
      authorName: staffUser.name || staffUser.username || "Faculty",
      note: cleanNote.slice(0, 1000),
      createdAt: new Date(),
    });
    await student.save();

    try {
      await AuditLog.create({
        actorId: staffUser._id,
        actorRole: staffUser.role,
        action: "STUDENT_FACULTY_NOTE_ADDED",
        targetType: "Student",
        targetId: student._id.toString(),
        details: { noteLength: cleanNote.length },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return student.facultyNotes;
  }

  /**
   * Returns all administrative platform settings
   */
  async getSettings() {
    const docs = await Setting.find({}).lean();
    const map = {};
    for (const doc of docs) map[doc.key] = doc.value;

    return {
      scoringWeights: map.scoring_weights || {
        commits: 30,
        pullRequests: 20,
        issues: 10,
        codeReviews: 15,
        repositories: 15,
        activeDays: 10,
      },
      requireApproval: Boolean(map.require_approval?.enabled),
      allowedEmailDomains:
        Array.isArray(map.allowed_email_domains?.domains) && map.allowed_email_domains.domains.length > 0
          ? map.allowed_email_domains.domains
          : env.ALLOWED_EMAIL_DOMAINS,
      syncConfiguration: map.sync_configuration || {
        syncIntervalMinutes: 60,
        trackAllPublicReposDefault: true,
        maxTrackedReposPerStudent: 50,
        autoSyncNewRegistrations: true,
      },
      inactivityRule: map.inactivity_rule || { days: 14 },
    };
  }

  /**
   * Updates administrative platform settings with validation & audit logging
   */
  async updateSettings(payload, adminUser, reqMeta = {}) {
    const updates = [];

    if (payload.scoringWeights) {
      const WeightSchema = z.object({
        commits: z.coerce.number().min(0).max(100),
        pullRequests: z.coerce.number().min(0).max(100),
        issues: z.coerce.number().min(0).max(100),
        codeReviews: z.coerce.number().min(0).max(100),
        repositories: z.coerce.number().min(0).max(100),
        activeDays: z.coerce.number().min(0).max(100),
      });
      const parsedWeights = WeightSchema.parse(payload.scoringWeights);
      updates.push(
        Setting.findOneAndUpdate(
          { key: "scoring_weights" },
          { $set: { value: parsedWeights, updatedBy: adminUser._id, updatedAt: new Date() } },
          { upsert: true }
        )
      );
    }

    if (payload.requireApproval !== undefined) {
      updates.push(
        Setting.findOneAndUpdate(
          { key: "require_approval" },
          { $set: { value: { enabled: Boolean(payload.requireApproval) }, updatedBy: adminUser._id, updatedAt: new Date() } },
          { upsert: true }
        )
      );
    }

    if (payload.allowedEmailDomains !== undefined) {
      const rawList = Array.isArray(payload.allowedEmailDomains)
        ? payload.allowedEmailDomains
        : String(payload.allowedEmailDomains).split(",");
      const domains = rawList
        .map((d) => String(d).trim().toLowerCase().replace(/^@/, ""))
        .filter(Boolean);
      if (domains.length === 0) {
        throw new ApiError(400, "At least one allowed email domain is required.");
      }
      updates.push(
        Setting.findOneAndUpdate(
          { key: "allowed_email_domains" },
          { $set: { value: { domains }, updatedBy: adminUser._id, updatedAt: new Date() } },
          { upsert: true }
        )
      );
    }

    if (payload.syncIntervalMinutes !== undefined || payload.syncConfiguration) {
      const existingSync = (await Setting.findOne({ key: "sync_configuration" }).lean())?.value || {};
      const nextInterval = Math.min(1440, Math.max(15, parseInt(payload.syncIntervalMinutes ?? payload.syncConfiguration?.syncIntervalMinutes ?? existingSync.syncIntervalMinutes ?? 60, 10) || 60));
      const nextSyncConfig = {
        ...existingSync,
        ...(payload.syncConfiguration || {}),
        syncIntervalMinutes: nextInterval,
      };
      updates.push(
        Setting.findOneAndUpdate(
          { key: "sync_configuration" },
          { $set: { value: nextSyncConfig, updatedBy: adminUser._id, updatedAt: new Date() } },
          { upsert: true }
        )
      );
    }

    if (payload.inactivityDays !== undefined || payload.inactivityRule?.days !== undefined) {
      const days = Math.min(180, Math.max(1, parseInt(payload.inactivityDays ?? payload.inactivityRule?.days ?? 14, 10) || 14));
      updates.push(
        Setting.findOneAndUpdate(
          { key: "inactivity_rule" },
          { $set: { value: { days }, updatedBy: adminUser._id, updatedAt: new Date() } },
          { upsert: true }
        )
      );
    }

    await Promise.all(updates);

    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: "ADMIN_SETTINGS_UPDATED",
        targetType: "Setting",
        targetId: "platform",
        details: { updatedKeys: Object.keys(payload || {}) },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return this.getSettings();
  }

  /**
   * Returns inactivity rules, at-risk students, failed syncs, and pending approvals
   */
  async getAlerts({ department = "all", days } = {}) {
    const ruleDoc = await Setting.findOne({ key: "inactivity_rule" }).lean();
    const thresholdDays = days ? Math.max(1, parseInt(days, 10) || 14) : ruleDoc?.value?.days || 14;

    const [inactiveResult, failedSyncs, pendingStudents] = await Promise.all([
      this.getInactiveStudents({ department, days: thresholdDays, page: 1, limit: 50 }),
      Student.find({
        ...(department && department !== "all" ? { department } : {}),
        deletedAt: null,
        syncStatus: "failed",
      })
        .select("fullName name rollNumber department batch githubUsername lastSyncedAt syncStatus")
        .lean(),
      Student.find({
        ...(department && department !== "all" ? { department } : {}),
        deletedAt: null,
        status: "pending",
      })
        .select("fullName name rollNumber universityEmail department batch githubUsername registeredAt")
        .sort({ registeredAt: -1 })
        .lean(),
    ]);

    return {
      thresholdDays,
      inactiveStudents: inactiveResult.inactiveStudents,
      inactiveCount: inactiveResult.totalInactiveCount,
      failedSyncs,
      pendingApprovals: pendingStudents,
    };
  }

  /**
   * Returns Sync Manager telemetry: quota, status counts, per-student sync states, recent runs
   */
  async getSyncOverview() {
    const [rateLimit, students, recentRuns, statusGroups] = await Promise.all([
      rateLimitManager.getLatestStatus(),
      Student.find({ deletedAt: null })
        .select("fullName name rollNumber department batch githubUsername syncStatus lastSyncedAt publicRepoCount activityScore")
        .sort({ lastSyncedAt: -1 })
        .limit(100)
        .lean(),
      SyncRun.find({})
        .sort({ startedAt: -1 })
        .limit(20)
        .populate("student", "fullName rollNumber githubUsername department")
        .lean(),
      Student.aggregate([
        { $match: { deletedAt: null } },
        { $group: { _id: "$syncStatus", count: { $sum: 1 } } },
      ]),
    ]);

    const statusCounts = { synced: 0, in_progress: 0, pending: 0, failed: 0 };
    statusGroups.forEach((g) => {
      if (g._id) statusCounts[g._id] = g.count;
    });

    return {
      rateLimit,
      statusCounts,
      students,
      recentRuns,
    };
  }

  /**
   * Retries all failed or pending student syncs
   */
  async retryFailedSyncs(adminUser, reqMeta = {}) {
    const candidates = await Student.find({
      deletedAt: null,
      status: "active",
      syncStatus: { $in: ["failed", "pending"] },
    })
      .select("_id rollNumber githubUsername")
      .limit(15)
      .lean();

    for (const s of candidates) {
      await Student.findByIdAndUpdate(s._id, { $set: { syncStatus: "in_progress" } });
      await dispatchInitialSync(s._id, { mode: "manual" }).catch(() => {});
    }

    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: "ADMIN_SYNC_RETRY_FAILED",
        targetType: "Sync",
        targetId: "batch",
        details: { retriedCount: candidates.length },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return { retriedCount: candidates.length };
  }

  /**
   * Admin edits student details with audit logging
   */
  async editStudent(id, data, adminUser, reqMeta = {}) {
    const student = await Student.findById(id);
    if (!student) {
      throw new ApiError(404, "Student not found");
    }

    const allowed = [
      "fullName",
      "department",
      "batch",
      "trackAllPublicRepos",
      "trackedRepositories",
      "universityEmail",
      "rollNumber",
    ];

    for (const key of allowed) {
      if (data[key] !== undefined) {
        student[key] = data[key];
        if (key === "fullName") student.name = data[key];
        if (key === "universityEmail") student.email = data[key];
      }
    }

    try {
      await student.save();
    } catch (err) {
      if (err.code === 11000) {
        const field = Object.keys(err.keyPattern || {})[0] || "field";
        throw new ApiError(409, `Duplicate value for ${field}: a student with this ${field} already exists.`);
      }
      throw err;
    }

    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: "STUDENT_UPDATED",
        targetType: "Student",
        targetId: student._id.toString(),
        details: { updatedFields: Object.keys(data) },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return student.toJSON();
  }

  /**
   * Admin updates student status (active/inactive)
   */
  async updateStudentStatus(studentId, statusData, actor, reqMeta = {}) {
    const student = await Student.findById(studentId);
    if (!student) {
      throw new ApiError(404, "Student not found");
    }

    let nextStatus = "active";
    let nextIsActive = true;

    if (typeof statusData === "object" && statusData !== null) {
      if (statusData.status === "inactive" || statusData.isActive === false) {
        nextStatus = "inactive";
        nextIsActive = false;
      } else if (statusData.status === "active" || statusData.isActive === true) {
        nextStatus = "active";
        nextIsActive = true;
      }
    } else if (typeof statusData === "boolean") {
      nextIsActive = statusData;
      nextStatus = statusData ? "active" : "inactive";
    }

    student.status = nextStatus;
    student.isActive = nextIsActive;
    await student.save();

    try {
      await AuditLog.create({
        actorId: actor._id,
        actorRole: actor.role,
        action: "STUDENT_STATUS_UPDATE",
        targetType: "Student",
        targetId: student._id.toString(),
        details: { status: nextStatus, isActive: nextIsActive },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return student.toJSON();
  }

  /**
   * Admin deletes a student (soft-delete or purge)
   */
  async deleteStudent(studentId, { purge = false } = {}, adminUser, reqMeta = {}) {
    const student = await Student.findById(studentId);
    if (!student) {
      throw new ApiError(404, "Student not found");
    }

    if (purge) {
      await Promise.all([
        Commit.deleteMany({ studentId }),
        Contribution.deleteMany({ studentId }),
        Repository.deleteMany({ studentId }),
        Student.findByIdAndDelete(studentId),
      ]);

      try {
        await AuditLog.create({
          actorId: adminUser._id,
          actorRole: adminUser.role,
          action: "STUDENT_PURGED",
          targetType: "Student",
          targetId: studentId.toString(),
          details: { rollNumber: student.rollNumber, email: student.universityEmail },
          ipAddress: reqMeta.ip || "",
          userAgent: reqMeta.userAgent || "",
        });
      } catch (_) {}

      return { message: "Student and associated telemetry permanently purged" };
    }

    // Soft delete
    student.status = "inactive";
    student.isActive = false;
    student.isDeleted = true;
    student.deletedAt = new Date();
    await student.save();

    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: "STUDENT_DELETED",
        targetType: "Student",
        targetId: studentId.toString(),
        details: { rollNumber: student.rollNumber, softDelete: true },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return { message: "Student deactivated and archived successfully" };
  }

  /**
   * Admin triggers re-sync with 5-minute cooldown
   */
  async syncStudent(studentId, adminUser, reqMeta = {}) {
    const student = await Student.findById(studentId);
    if (!student) {
      throw new ApiError(404, "Student not found");
    }

    // 5-minute cooldown check (300 seconds)
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    if (student.lastSyncedAt && student.lastSyncedAt > fiveMinutesAgo) {
      const waitMinutes = Math.ceil((student.lastSyncedAt.getTime() + 5 * 60 * 1000 - Date.now()) / 60000);
      throw new ApiError(429, `Sync cooldown in effect. Please wait ${waitMinutes} minute(s) between manual syncs.`);
    }

    student.syncStatus = "in_progress";
    student.lastSyncedAt = new Date();
    await student.save();

    dispatchInitialSync(student._id).catch((err) =>
      logger.warn(`Manual re-sync dispatch notice: ${err.message}`)
    );

    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: "STUDENT_SYNC_TRIGGERED",
        targetType: "Student",
        targetId: student._id.toString(),
        details: { rollNumber: student.rollNumber, githubUsername: student.githubUsername },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return student.toJSON();
  }

  /**
   * Retrieves list of faculty members
   */
  async listFaculty({ search, page = 1, limit = 20 }) {
    const query = { role: "faculty" };

    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [{ name: regex }, { username: regex }, { email: regex }, { department: regex }];
    }

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const perPage = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
    const skip = (currentPage - 1) * perPage;

    const [faculty, totalCount] = await Promise.all([
      Staff.find(query)
        .select("-password")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(perPage)
        .lean(),
      Staff.countDocuments(query),
    ]);

    const totalPages = Math.ceil(totalCount / perPage) || 1;

    return {
      faculty,
      pagination: {
        page: currentPage,
        limit: perPage,
        totalCount,
        totalPages,
      },
    };
  }

  /**
   * Admin updates faculty account status (activate/deactivate)
   */
  async updateFacultyStatus(facultyId, { isActive }, adminUser, reqMeta = {}) {
    const faculty = await Staff.findOne({ _id: facultyId, role: "faculty" });
    if (!faculty) {
      throw new ApiError(404, "Faculty member not found");
    }

    faculty.isActive = Boolean(isActive);
    await faculty.save();

    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: "FACULTY_STATUS_UPDATED",
        targetType: "Staff",
        targetId: faculty._id.toString(),
        details: { isActive: faculty.isActive, username: faculty.username },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return faculty.toJSON();
  }

  /**
   * Admin deletes faculty account
   */
  async deleteFaculty(facultyId, adminUser, reqMeta = {}) {
    if (adminUser._id.toString() === facultyId.toString()) {
      throw new ApiError(400, "Administrators cannot delete their own account");
    }

    const faculty = await Staff.findOne({ _id: facultyId, role: "faculty" });
    if (!faculty) {
      throw new ApiError(404, "Faculty member not found");
    }

    await Staff.findByIdAndDelete(facultyId);

    try {
      await AuditLog.create({
        actorId: adminUser._id,
        actorRole: adminUser.role,
        action: "FACULTY_DELETED",
        targetType: "Staff",
        targetId: facultyId.toString(),
        details: { username: faculty.username, email: faculty.email },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    } catch (_) {}

    return { message: `Faculty member ${faculty.name} deleted successfully` };
  }

  /**
   * CSV bulk import with strict validation, per-row report, dry-run support, and bulk sync.
   */
  async importStudents({ csvContent, rows, dryRun = true }, adminUser, reqMeta = {}) {
    let parsedRows = [];

    if (Array.isArray(rows) && rows.length > 0) {
      parsedRows = rows;
    } else if (typeof csvContent === "string" && csvContent.trim()) {
      const lines = csvContent
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length < 2) {
        throw new ApiError(400, "CSV must contain a header row and at least one student data row.");
      }

      // Parse header line (strip BOM, quotes, lowercase)
      const headers = lines[0]
        .replace(/^\uFEFF/, "")
        .split(/[,;\t]/)
        .map((h) => h.replace(/^["']|["']$/g, "").trim().toLowerCase());

      const getColIndex = (...candidates) => {
        const exact = headers.findIndex((h) => candidates.some((c) => h === c));
        if (exact !== -1) return exact;
        return headers.findIndex((h) => candidates.some((c) => h.includes(c)));
      };

      const rollIdx = getColIndex("rollnumber", "roll_number", "roll no", "roll", "studentid", "student_id");
      const nameIdx = getColIndex("fullname", "full_name", "student name", "student_name", "name");
      const emailIdx = getColIndex("universityemail", "university_email", "email", "college email");
      const deptIdx = getColIndex("department", "dept");
      const batchIdx = getColIndex("batch", "academic batch");
      const githubIdx = getColIndex("githubusername", "github_username", "github", "username");

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        const cols = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map((c) =>
          c.replace(/^["']|["']$/g, "").trim()
        );

        parsedRows.push({
          rowNumber: i + 1,
          rollNumber: rollIdx !== -1 ? cols[rollIdx] || "" : cols[0] || "",
          fullName: nameIdx !== -1 ? cols[nameIdx] || "" : cols[1] || "",
          universityEmail: emailIdx !== -1 ? cols[emailIdx] || "" : cols[2] || "",
          department: deptIdx !== -1 ? cols[deptIdx] || "CSE" : cols[3] || "CSE",
          batch: batchIdx !== -1 ? cols[batchIdx] || "2024-2028" : cols[4] || "2024-2028",
          githubUsername: githubIdx !== -1 ? cols[githubIdx] || "" : cols[5] || "",
        });
      }
    } else {
      throw new ApiError(400, "Please provide 'csvContent' as a string or 'rows' as an array.");
    }

    if (parsedRows.length === 0) {
      throw new ApiError(400, "No data rows found to import.");
    }

    // Rules
    const rollRegex = new RegExp(env.ROLL_NUMBER_REGEX || "^[0-9]{2}[A-Z]{2}[0-9]{3}$");
    const allowedDomains = (Array.isArray(env.ALLOWED_EMAIL_DOMAINS)
      ? env.ALLOWED_EMAIL_DOMAINS
      : (env.ALLOWED_EMAIL_DOMAINS || "campus.edu,student.campus.edu,faculty.campus.edu").split(",")
    ).map((d) => d.trim().toLowerCase());
    const validDepts = ["CSE", "ECE", "EEE", "MECH", "CIVIL", "IT", "AIDS", "AIML", "CSBS", "General"];
    const githubUserRegex = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
    const batchRegex = /^\d{4}-\d{4}$/;

    // In-file duplicate tracking
    const seenRolls = new Set();
    const seenEmails = new Set();
    const seenGithubs = new Set();

    // Query existing students from DB
    const candidateRolls = parsedRows.map((r) => (r.rollNumber || "").trim().toUpperCase()).filter(Boolean);
    const candidateEmails = parsedRows.map((r) => (r.universityEmail || "").trim().toLowerCase()).filter(Boolean);
    const candidateGithubs = parsedRows.map((r) => (r.githubUsername || "").trim().toLowerCase()).filter(Boolean);

    const existingStudents = await Student.find({
      $or: [
        { rollNumber: { $in: candidateRolls } },
        { universityEmail: { $in: candidateEmails } },
        { githubUsername: { $in: candidateGithubs } },
      ],
    }).select("rollNumber universityEmail githubUsername").lean();

    const existingRollMap = new Set(existingStudents.map((s) => s.rollNumber?.toUpperCase()));
    const existingEmailMap = new Set(existingStudents.map((s) => s.universityEmail?.toLowerCase()));
    const existingGithubMap = new Set(existingStudents.map((s) => s.githubUsername?.toLowerCase()));

    const results = [];
    const validDocsToInsert = [];

    for (let idx = 0; idx < parsedRows.length; idx++) {
      const raw = parsedRows[idx];
      const rowNum = raw.rowNumber || idx + 2;
      const errors = [];

      const roll = (raw.rollNumber || "").trim().toUpperCase();
      const name = (raw.fullName || "").trim();
      const email = (raw.universityEmail || "").trim().toLowerCase();
      const dept = (raw.department || "").trim().toUpperCase();
      const batch = (raw.batch || "").trim();
      const github = (raw.githubUsername || "").trim().toLowerCase();

      // Field validations
      if (!roll) {
        errors.push("Roll number is required");
      } else if (!rollRegex.test(roll)) {
        errors.push(`Roll number '${roll}' does not match institutional format`);
      }

      if (!name || name.length < 2) {
        errors.push("Full name must be at least 2 characters");
      }

      if (!email) {
        errors.push("University email is required");
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push("Invalid email format");
      } else {
        const domain = email.split("@")[1];
        if (!allowedDomains.includes(domain)) {
          errors.push(`Email domain '@${domain}' is not authorized. Must be one of: ${allowedDomains.join(", ")}`);
        }
      }

      if (!dept || !validDepts.includes(dept)) {
        errors.push(`Department '${dept}' is invalid. Allowed: ${validDepts.join(", ")}`);
      }

      if (!batch || !batchRegex.test(batch)) {
        errors.push(`Batch '${batch}' must follow YYYY-YYYY format (e.g. 2024-2028)`);
      }

      if (!github) {
        errors.push("GitHub username is required");
      } else if (!githubUserRegex.test(github)) {
        errors.push(`GitHub username '${github}' is invalid`);
      }

      // In-file duplicate checks
      if (roll && seenRolls.has(roll)) {
        errors.push(`Duplicate roll number '${roll}' within this CSV`);
      }
      if (email && seenEmails.has(email)) {
        errors.push(`Duplicate email '${email}' within this CSV`);
      }
      if (github && seenGithubs.has(github)) {
        errors.push(`Duplicate GitHub username '${github}' within this CSV`);
      }

      // Database duplicate checks
      if (roll && existingRollMap.has(roll)) {
        errors.push(`Roll number '${roll}' is already registered in the database`);
      }
      if (email && existingEmailMap.has(email)) {
        errors.push(`Email '${email}' is already registered in the database`);
      }
      if (github && existingGithubMap.has(github)) {
        errors.push(`GitHub username '${github}' is already registered in the database`);
      }

      if (roll) seenRolls.add(roll);
      if (email) seenEmails.add(email);
      if (github) seenGithubs.add(github);

      const isValid = errors.length === 0;

      results.push({
        row: rowNum,
        rollNumber: roll,
        fullName: name,
        universityEmail: email,
        department: dept,
        batch,
        githubUsername: github,
        status: isValid ? "valid" : "invalid",
        errors,
      });

      if (isValid) {
        validDocsToInsert.push({
          rollNumber: roll,
          fullName: name,
          name,
          universityEmail: email,
          email,
          department: dept,
          batch,
          githubUsername: github,
          trackAllPublicRepos: true,
          status: "active",
          isActive: true,
          syncStatus: "pending",
          role: "student",
          registeredBy: adminUser._id,
          registeredAt: new Date(),
        });
      }
    }

    const summary = {
      totalRows: parsedRows.length,
      validCount: validDocsToInsert.length,
      invalidCount: parsedRows.length - validDocsToInsert.length,
      dryRun: Boolean(dryRun),
    };

    let insertedStudents = [];

    if (!dryRun && validDocsToInsert.length > 0) {
      insertedStudents = await Student.insertMany(validDocsToInsert);

      // Write AuditLog
      try {
        await AuditLog.create({
          actorId: adminUser._id,
          actorRole: adminUser.role,
          action: "STUDENT_BULK_IMPORTED",
          targetType: "Student",
          targetId: "bulk",
          details: {
            totalRows: parsedRows.length,
            validCount: validDocsToInsert.length,
            importedCount: insertedStudents.length,
            invalidCount: parsedRows.length - validDocsToInsert.length,
            insertedIds: insertedStudents.map((s) => s._id.toString()),
          },
          ipAddress: reqMeta.ip || "",
          userAgent: reqMeta.userAgent || "",
        });
      } catch (_) {}

      // Trigger background sync for imported students
      for (const st of insertedStudents) {
        dispatchInitialSync(st._id).catch(() => {});
      }
    }

    return {
      dryRun: Boolean(dryRun),
      totalRows: parsedRows.length,
      validCount: validDocsToInsert.length,
      errorCount: parsedRows.length - validDocsToInsert.length,
      invalidCount: parsedRows.length - validDocsToInsert.length,
      summary,
      results,
      importedCount: insertedStudents.length,
      insertedStudents: insertedStudents.map((s) => ({
        id: s._id,
        rollNumber: s.rollNumber,
        fullName: s.fullName,
        universityEmail: s.universityEmail,
        githubUsername: s.githubUsername,
      })),
    };
  }
}

export const adminService = new AdminService();
