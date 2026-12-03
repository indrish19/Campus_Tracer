import mongoose from "mongoose";
import { Student } from "../../models/Student.js";
import { GithubAccount } from "../../models/GithubAccount.js";
import { Repository } from "../../models/Repository.js";
import { Commit } from "../../models/Commit.js";
import { Contribution } from "../../models/Contribution.js";
import { Technology } from "../../models/Technology.js";
import { Project } from "../../models/Project.js";
import { AuditLog } from "../../models/AuditLog.js";
import { ApiError } from "../../utils/ApiError.js";

export class StudentsService {
  /**
   * Search and list campus students with department/batch filters and pagination
   */
  async listStudents({
    search = "",
    department,
    batch,
    section,
    role = "student",
    isActive = true,
    page = 1,
    limit = 20,
    sortBy = "createdAt",
    sortOrder = "desc",
  }) {
    const query = {};

    if (isActive !== undefined && isActive !== null) {
      query.isActive = isActive === "true" || isActive === true;
    }

    if (role && role !== "all") {
      query.role = role;
    }

    if (department) {
      query.department = { $regex: new RegExp(`^${department}$`, "i") };
    }

    if (batch) {
      query.batch = batch;
    }

    if (section) {
      query.section = section.toUpperCase();
    }

    if (search && search.trim()) {
      const term = search.trim();
      query.$or = [
        { name: { $regex: term, $options: "i" } },
        { email: { $regex: term, $options: "i" } },
        { rollNumber: { $regex: term, $options: "i" } },
        { githubUsername: { $regex: term, $options: "i" } },
      ];
    }

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const perPage = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
    const skip = (currentPage - 1) * perPage;

    const allowedSortFields = [
      "name",
      "email",
      "rollNumber",
      "department",
      "batch",
      "createdAt",
    ];
    const sortField = allowedSortFields.includes(sortBy) ? sortBy : "createdAt";
    const sortDirection = sortOrder.toLowerCase() === "asc" ? 1 : -1;

    const [students, total] = await Promise.all([
      Student.find(query)
        .sort({ [sortField]: sortDirection })
        .skip(skip)
        .limit(perPage)
        .populate({
          path: "githubAccountId",
          select: "avatarUrl publicRepos followers following githubId connectedAt",
        })
        .lean(),
      Student.countDocuments(query),
    ]);

    return {
      students,
      pagination: {
        page: currentPage,
        limit: perPage,
        total,
        totalPages: Math.ceil(total / perPage),
        hasNextPage: skip + students.length < total,
        hasPrevPage: currentPage > 1,
      },
    };
  }

  /**
   * Get single student profile by ID
   */
  async getStudentById(studentId) {
    if (!mongoose.Types.ObjectId.isValid(studentId)) {
      throw new ApiError(400, "Invalid student ID format");
    }

    const student = await Student.findById(studentId)
      .populate({
        path: "githubAccountId",
        select: "avatarUrl publicRepos followers following githubId connectedAt",
      })
      .lean();

    if (!student) {
      throw new ApiError(404, "Student profile not found");
    }

    return student;
  }

  /**
   * Update student profile fields with role-based field isolation
   */
  async updateStudentProfile(studentId, updateData, requester) {
    if (!mongoose.Types.ObjectId.isValid(studentId)) {
      throw new ApiError(400, "Invalid student ID format");
    }

    const student = await Student.findById(studentId);
    if (!student) {
      throw new ApiError(404, "Student profile not found");
    }

    const isStudentSelf = requester.role === "student";
    const isPrivileged = ["faculty", "coordinator", "admin"].includes(
      requester.role
    );

    if (isStudentSelf && requester._id.toString() !== studentId.toString()) {
      throw new ApiError(
        403,
        "Access forbidden: Students can only update their own profile."
      );
    }

    // Whitelist allowed fields based on role
    const allowedFields = isPrivileged
      ? ["name", "rollNumber", "department", "batch", "section", "isActive"]
      : ["name", "rollNumber", "department", "batch", "section"];

    const sanitizedUpdates = {};
    for (const field of allowedFields) {
      if (updateData[field] !== undefined) {
        sanitizedUpdates[field] = updateData[field];
      }
    }

    if (Object.keys(sanitizedUpdates).length === 0) {
      throw new ApiError(400, "No valid editable fields provided in update");
    }

    const updatedStudent = await Student.findByIdAndUpdate(
      studentId,
      { $set: sanitizedUpdates },
      { returnDocument: "after", runValidators: true }
    ).populate({
      path: "githubAccountId",
      select: "avatarUrl publicRepos followers following githubId connectedAt",
    });

    return updatedStudent;
  }

  /**
   * Aggregates comprehensive developer metrics, activity timeline, and skills for student
   */
  async getStudentActivity(studentId) {
    if (!mongoose.Types.ObjectId.isValid(studentId)) {
      throw new ApiError(400, "Invalid student ID format");
    }

    const student = await Student.findById(studentId)
      .populate("githubAccountId")
      .lean();

    if (!student) {
      throw new ApiError(404, "Student not found");
    }

    const [
      repositories,
      commits,
      contributions,
      technologies,
      projects,
    ] = await Promise.all([
      Repository.find({ studentId }).lean(),
      Commit.find({ studentId })
        .sort({ committedAt: -1 })
        .limit(10)
        .lean(),
      Contribution.find({ studentId })
        .sort({ date: -1 })
        .limit(365)
        .lean(),
      Technology.find({ studentId }).lean(),
      Project.find({
        $or: [{ teamLeadId: studentId }, { "members.studentId": studentId }],
      })
        .select("name title description status progress currentMilestone")
        .lean(),
    ]);

    // Aggregate repository statistics
    const totalRepositories = repositories.length;
    const trackedRepositories = repositories.filter((r) => r.isTracking).length;
    let totalStars = 0;
    let totalForks = 0;
    const languageCounts = {};

    for (const repo of repositories) {
      totalStars += repo.stargazersCount || 0;
      totalForks += repo.forksCount || 0;
      if (repo.primaryLanguage) {
        languageCounts[repo.primaryLanguage] =
          (languageCounts[repo.primaryLanguage] || 0) + 1;
      }
    }

    const topLanguages = Object.entries(languageCounts)
      .map(([language, count]) => ({ language, count }))
      .sort((a, b) => b.count - a.count);

    // Aggregate contributions & streak
    let totalContributionCount = 0;
    let currentStreak = 0;
    let longestStreak = 0;
    let tempStreak = 0;

    // Contributions are sorted descending by date
    const chronologicalContributions = [...contributions].reverse();
    for (const c of chronologicalContributions) {
      totalContributionCount += c.totalContributions || 0;
      if (c.totalContributions > 0) {
        tempStreak++;
        if (tempStreak > longestStreak) {
          longestStreak = tempStreak;
        }
      } else {
        tempStreak = 0;
      }
    }

    // Current streak (working backwards from most recent contribution)
    for (const c of contributions) {
      if (c.totalContributions > 0) {
        currentStreak++;
      } else {
        break;
      }
    }

    // Total commit stats
    const totalCommitsCount = await Commit.countDocuments({ studentId });

    return {
      student: {
        _id: student._id,
        name: student.name,
        email: student.email,
        rollNumber: student.rollNumber,
        department: student.department,
        batch: student.batch,
        section: student.section,
        role: student.role,
        githubUsername: student.githubUsername,
        githubConnected: Boolean(student.githubAccountId),
      },
      metrics: {
        totalRepositories,
        trackedRepositories,
        totalCommits: totalCommitsCount,
        totalStars,
        totalForks,
        totalContributions: totalContributionCount,
        currentStreakDays: currentStreak,
        longestStreakDays: longestStreak,
        topLanguages,
      },
      skills: technologies.map((t) => ({
        name: t.name,
        category: t.category,
        proficiencyScore: t.proficiencyScore,
        commitCount: t.commitCount,
        lastUsedAt: t.lastUsedAt,
      })),
      projects,
      recentCommits: commits.map((c) => ({
        sha: c.sha,
        message: c.message,
        committedAt: c.committedAt,
        repositoryName: c.repositoryName,
        additions: c.additions,
        deletions: c.deletions,
      })),
    };
  }

  /**
   * Deactivate student account
   */
  async deactivateStudent(studentId) {
    if (!mongoose.Types.ObjectId.isValid(studentId)) {
      throw new ApiError(400, "Invalid student ID format");
    }

    const student = await Student.findByIdAndUpdate(
      studentId,
      { $set: { isActive: false } },
      { returnDocument: "after" }
    );

    if (!student) {
      throw new ApiError(404, "Student profile not found");
    }

    return student;
  }

  /**
   * Retrieves data passport transparency report for the student
   */
  async getDataPassport(studentId) {
    const student = await Student.findById(studentId);
    if (!student) {
      throw new ApiError(404, "Student profile not found");
    }

    const [commitsCount, repositoriesCount, contributionsCount] =
      await Promise.all([
        Commit.countDocuments({ studentId }),
        Repository.countDocuments({ studentId }),
        Contribution.countDocuments({ studentId }),
      ]);

    return {
      studentId: student._id,
      dataCollected: {
        commitsTracked: commitsCount,
        repositoriesSelected: repositoriesCount,
        dailyContributionRecords: contributionsCount,
        personalIdentifiers: ["name", "email", "githubUsername", "rollNumber", "department"],
      },
      retentionPolicy: {
        duration: "Active academic enrollment session",
        autoPurgeNotice: "Data can be exported or purged on demand under GDPR & campus privacy standards.",
        exportFormat: "JSON",
      },
      visibility: {
        isProfilePublic: student.isProfilePublic || false,
        facultyAccessOnly: true,
        accessTokenStorage: "AES-256-GCM hardware/memory encrypted; never exposed to browser",
      },
    };
  }

  /**
   * Comprehensive data export JSON dump of student's telemetry
   */
  async exportData(studentId) {
    const student = await Student.findById(studentId).lean();
    if (!student) {
      throw new ApiError(404, "Student profile not found");
    }

    delete student.password;

    const [githubAccount, repositories, commits, contributions] =
      await Promise.all([
        GithubAccount.findOne({ studentId, isActive: true })
          .select("-accessToken -refreshToken")
          .lean(),
        Repository.find({ studentId }).lean(),
        Commit.find({ studentId }).lean(),
        Contribution.find({ studentId }).lean(),
      ]);

    return {
      exportedAt: new Date().toISOString(),
      student,
      githubAccount: githubAccount || null,
      repositories,
      commits,
      contributions,
    };
  }

  /**
   * Purges telemetry data and records an immutable audit log entry
   */
  async deleteData(studentId, actorUser, reqMeta = {}) {
    const student = await Student.findById(studentId);
    if (!student) {
      throw new ApiError(404, "Student profile not found");
    }

    const [deletedCommits, deletedContributions, deletedRepos] =
      await Promise.all([
        Commit.deleteMany({ studentId }),
        Contribution.deleteMany({ studentId }),
        Repository.deleteMany({ studentId }),
      ]);

    // Reset account sync metrics
    await GithubAccount.updateMany(
      { studentId },
      {
        $set: {
          syncStatus: "idle",
          totalPublicRepos: 0,
          totalPrivateRepos: 0,
          lastSyncedAt: null,
        },
      }
    );

    await AuditLog.create({
      actorId: actorUser._id,
      actorRole: actorUser.role,
      action: "student_telemetry_purged",
      targetType: "student",
      targetId: String(studentId),
      details: {
        deletedCommitsCount: deletedCommits.deletedCount,
        deletedContributionsCount: deletedContributions.deletedCount,
        deletedRepositoriesCount: deletedRepos.deletedCount,
      },
      ipAddress: reqMeta.ip || "",
      userAgent: reqMeta.userAgent || "",
    });

    return {
      success: true,
      message: "Telemetry and activity data successfully purged from campus records.",
      deleted: {
        commits: deletedCommits.deletedCount,
        contributions: deletedContributions.deletedCount,
        repositories: deletedRepos.deletedCount,
      },
    };
  }

  /**
   * Role-checked profile inspection for faculty/admin with automatic audit logging
   */
  async getStudentProfileWithAudit(targetStudentId, requesterUser, reqMeta = {}) {
    const student = await this.getStudentById(targetStudentId);

    // If inspected by faculty, coordinator, or admin, record an audit entry
    if (requesterUser.role !== "student" || String(requesterUser._id) !== String(targetStudentId)) {
      await AuditLog.create({
        actorId: requesterUser._id,
        actorRole: requesterUser.role,
        action: "student_profile_inspected",
        targetType: "student",
        targetId: String(targetStudentId),
        details: {
          studentName: student.name,
          department: student.department,
        },
        ipAddress: reqMeta.ip || "",
        userAgent: reqMeta.userAgent || "",
      });
    }

    return student;
  }
}

export const studentsService = new StudentsService();
