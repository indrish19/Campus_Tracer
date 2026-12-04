import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { Student } from "../../models/Student.js";
import { Repository } from "../../models/Repository.js";
import { Commit } from "../../models/Commit.js";
import { PullRequest } from "../../models/PullRequest.js";
import { Issue } from "../../models/Issue.js";
import { adminService } from "../admin/admin.service.js";
import { contributorsService } from "../contributors/contributors.service.js";
import { rankingsService } from "../rankings/rankings.service.js";
import { activityService } from "../activity/activity.service.js";

function escapeCsv(val) {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export class ExportService {
  async fetchExportData(type, filters = {}) {
    switch (type) {
      case "activity": {
        const eventType = filters.eventType || filters.activityType || (filters.type === "activity" ? "all" : filters.type) || "all";
        const result = await activityService.getActivityFeed(null, {
          type: eventType,
          studentId: filters.studentId,
          repositoryId: filters.repositoryId,
          timeRange: filters.timeRange || "all",
          search: filters.search,
          page: 1,
          limit: 1000,
        });

        const formatted = (result.events || []).map((e) => ({
          type: e.type.toUpperCase(),
          studentName: e.student?.fullName || e.student?.name || "",
          githubUsername: e.student?.githubUsername || e.metadata?.authorLogin || "",
          department: e.student?.department || "",
          repository: e.repository?.name || e.repository?.fullName || "",
          title: e.title || "",
          description: e.description || "",
          refId: e.refId || "",
          occurredAt: e.occurredAt ? new Date(e.occurredAt).toISOString() : "",
        }));

        return {
          title: "Cohort Activity Stream",
          filename: `activity_stream_${Date.now()}`,
          columns: [
            { key: "type", header: "Event Type", width: 14 },
            { key: "studentName", header: "Student Name", width: 25 },
            { key: "githubUsername", header: "GitHub Handle", width: 20 },
            { key: "department", header: "Department", width: 14 },
            { key: "repository", header: "Repository", width: 28 },
            { key: "title", header: "Event Title", width: 40 },
            { key: "description", header: "Action", width: 22 },
            { key: "refId", header: "Reference", width: 12 },
            { key: "occurredAt", header: "Occurred At", width: 24 },
          ],
          rows: formatted,
        };
      }

      case "contributors": {
        const result = await contributorsService.getContributors(null, {
          department: filters.department,
          batch: filters.batch,
          repositoryId: filters.repositoryId,
          search: filters.search,
          sortBy: filters.sortBy || "score",
          sortOrder: filters.sortOrder || "desc",
          page: 1,
          limit: 1000,
        });

        const formatted = (result.contributors || []).map((c, idx) => ({
          rank: idx + 1,
          fullName: c.fullName || c.name || "",
          rollNumber: c.rollNumber || "",
          githubUsername: c.githubUsername || "",
          department: c.department || "",
          batch: c.batch || "",
          commits: c.commits || 0,
          prsMerged: c.pullRequests?.merged || c.prsMerged || 0,
          prsTotal: c.pullRequests?.total || c.prsTotal || 0,
          issuesClosed: c.issues?.closed || c.issuesClosed || 0,
          issuesTotal: c.issues?.total || c.issuesTotal || 0,
          additions: c.additions || 0,
          deletions: c.deletions || 0,
          netChanges: (c.additions || 0) - (c.deletions || 0),
          activityScore: c.activityScore || 0,
          streak: c.streak || 0,
        }));

        return {
          title: "Cohort Contributors Multi-Metric Matrix",
          filename: `contributors_matrix_${Date.now()}`,
          columns: [
            { key: "rank", header: "Rank", width: 8 },
            { key: "fullName", header: "Student Name", width: 25 },
            { key: "rollNumber", header: "Roll Number", width: 15 },
            { key: "githubUsername", header: "GitHub Handle", width: 20 },
            { key: "department", header: "Department", width: 14 },
            { key: "batch", header: "Batch", width: 14 },
            { key: "commits", header: "Total Commits", width: 14 },
            { key: "prsMerged", header: "PRs Merged", width: 12 },
            { key: "prsTotal", header: "Total PRs", width: 12 },
            { key: "issuesClosed", header: "Issues Closed", width: 14 },
            { key: "issuesTotal", header: "Total Issues", width: 12 },
            { key: "additions", header: "Code Additions", width: 14 },
            { key: "deletions", header: "Code Deletions", width: 14 },
            { key: "activityScore", header: "Activity Score", width: 15 },
            { key: "streak", header: "Streak Days", width: 12 },
          ],
          rows: formatted,
        };
      }

      case "rankings": {
        const result = await rankingsService.getRankings(null, {
          department: filters.department,
          batch: filters.batch,
          timeRange: filters.timeRange || "all",
          search: filters.search,
          page: 1,
          limit: 1000,
        });

        const formatted = (result.rankings || []).map((r) => ({
          rank: r.rank,
          fullName: r.fullName || r.name || "",
          rollNumber: r.rollNumber || "",
          githubUsername: r.githubUsername || "",
          department: r.department || "",
          batch: r.batch || "",
          commits: r.commits || 0,
          pullRequests: r.pullRequests || 0,
          issues: r.issues || 0,
          reviews: r.reviews || 0,
          repositories: r.repositories || 0,
          additions: r.additions || 0,
          deletions: r.deletions || 0,
          activityScore: r.activityScore || 0,
          tier: r.tier || "Active",
          syncStatus: r.syncStatus || "idle",
        }));

        return {
          title: "Student Cohort Rankings",
          filename: `student_rankings_${Date.now()}`,
          columns: [
            { key: "rank", header: "Rank", width: 8 },
            { key: "fullName", header: "Student Name", width: 25 },
            { key: "rollNumber", header: "Roll Number", width: 15 },
            { key: "githubUsername", header: "GitHub Handle", width: 20 },
            { key: "department", header: "Department", width: 14 },
            { key: "batch", header: "Batch", width: 14 },
            { key: "commits", header: "Commits", width: 10 },
            { key: "pullRequests", header: "PRs", width: 8 },
            { key: "issues", header: "Issues", width: 8 },
            { key: "reviews", header: "Reviews", width: 10 },
            { key: "repositories", header: "Repos", width: 8 },
            { key: "additions", header: "Additions", width: 12 },
            { key: "deletions", header: "Deletions", width: 12 },
            { key: "activityScore", header: "Activity Score", width: 15 },
            { key: "tier", header: "Tier Badge", width: 12 },
            { key: "syncStatus", header: "Sync Status", width: 12 },
          ],
          rows: formatted,
        };
      }

      case "students": {
        const result = await adminService.getStudents({
          department: filters.department,
          batch: filters.batch,
          status: filters.status,
          search: filters.search,
          page: 1,
          limit: 1000,
        });
        return {
          title: "Registered Students Roster",
          filename: `students_roster_${Date.now()}`,
          columns: [
            { key: "rollNumber", header: "Roll Number", width: 15 },
            { key: "fullName", header: "Full Name", width: 25 },
            { key: "githubUsername", header: "GitHub Username", width: 20 },
            { key: "universityEmail", header: "University Email", width: 30 },
            { key: "department", header: "Department", width: 14 },
            { key: "batch", header: "Batch", width: 14 },
            { key: "status", header: "Status", width: 12 },
            { key: "syncStatus", header: "Sync Status", width: 12 },
            { key: "activityScore", header: "Score", width: 10 },
          ],
          rows: result.students || [],
        };
      }

      case "repositories": {
        const query = {};
        if (filters.search) {
          query.$or = [
            { name: { $regex: filters.search, $options: "i" } },
            { fullName: { $regex: filters.search, $options: "i" } },
            { primaryLanguage: { $regex: filters.search, $options: "i" } },
          ];
        }
        const repos = await Repository.find(query).sort({ updatedAt: -1 }).limit(1000).lean();
        return {
          title: "Tracked GitHub Repositories",
          filename: `tracked_repositories_${Date.now()}`,
          columns: [
            { key: "name", header: "Repository", width: 25 },
            { key: "fullName", header: "Full Name", width: 35 },
            { key: "primaryLanguage", header: "Language", width: 15 },
            { key: "stars", header: "Stars", width: 10 },
            { key: "forks", header: "Forks", width: 10 },
            { key: "commitCount", header: "Commits", width: 10 },
            { key: "prCount", header: "PRs", width: 8 },
            { key: "openIssues", header: "Open Issues", width: 12 },
            { key: "contributorCount", header: "Contributors", width: 14 },
          ],
          rows: repos,
        };
      }

      case "commits": {
        const query = {};
        if (filters.search) {
          query.$or = [
            { message: { $regex: filters.search, $options: "i" } },
            { sha: { $regex: filters.search, $options: "i" } },
            { authorLogin: { $regex: filters.search, $options: "i" } },
          ];
        }
        if (filters.studentId && filters.studentId !== "all") {
          query.studentId = filters.studentId;
        }
        if (filters.repositoryId && filters.repositoryId !== "all") {
          query.repositoryId = filters.repositoryId;
        }
        if (filters.branch && filters.branch !== "all") {
          query.branch = filters.branch;
        }

        let calculatedStart = filters.startDate ? new Date(filters.startDate) : null;
        let calculatedEnd = filters.endDate ? new Date(filters.endDate) : null;

        if (filters.timeRange && filters.timeRange !== "all") {
          const now = new Date();
          if (filters.timeRange === "today") {
            calculatedStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          } else if (filters.timeRange === "7d") {
            calculatedStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          } else if (filters.timeRange === "30d") {
            calculatedStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          } else if (filters.timeRange === "3m") {
            calculatedStart = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
          } else if (filters.timeRange === "6m") {
            calculatedStart = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000);
          }
        }

        if (calculatedStart || calculatedEnd) {
          query.committedDate = {};
          if (calculatedStart) query.committedDate.$gte = calculatedStart;
          if (calculatedEnd) {
            const end = new Date(calculatedEnd);
            end.setHours(23, 59, 59, 999);
            query.committedDate.$lte = end;
          }
        }

        const commits = await Commit.find(query)
          .sort({ committedDate: -1 })
          .limit(1000)
          .populate("studentId", "fullName rollNumber githubUsername")
          .populate("repositoryId", "name fullName")
          .lean();

        const formatted = commits.map((c) => ({
          sha: c.sha ? c.sha.substring(0, 7) : "",
          message: c.message ? c.message.split("\n")[0] : "",
          author: c.authorLogin || c.authorName || c.studentId?.githubUsername || "",
          studentName: c.studentId?.fullName || "",
          repository: c.repositoryId?.fullName || c.repositoryName || "",
          branch: c.branch || "main",
          additions: c.additions || 0,
          deletions: c.deletions || 0,
          committedDate: c.committedDate ? new Date(c.committedDate).toISOString() : "",
        }));

        return {
          title: "Git Commits Log",
          filename: `commits_log_${Date.now()}`,
          columns: [
            { key: "sha", header: "SHA", width: 10 },
            { key: "message", header: "Commit Message", width: 40 },
            { key: "author", header: "Author", width: 20 },
            { key: "studentName", header: "Student", width: 25 },
            { key: "repository", header: "Repository", width: 30 },
            { key: "branch", header: "Branch", width: 12 },
            { key: "additions", header: "Additions", width: 12 },
            { key: "deletions", header: "Deletions", width: 12 },
            { key: "committedDate", header: "Committed At", width: 24 },
          ],
          rows: formatted,
        };
      }

      case "issues": {
        const query = {};
        if (filters.search) {
          const s = filters.search.trim();
          query.$or = [
            { title: { $regex: s, $options: "i" } },
            { authorLogin: { $regex: s, $options: "i" } },
          ];
        }
        if (filters.studentId && filters.studentId !== "all") {
          query.student = filters.studentId;
        }
        if (filters.repositoryId && filters.repositoryId !== "all") {
          query.repository = filters.repositoryId;
        }
        if (filters.state && filters.state !== "all") {
          query.state = filters.state.toLowerCase();
        }
        if (filters.label && filters.label !== "all") {
          query.labels = filters.label;
        }

        const issues = await Issue.find(query)
          .sort({ createdAt: -1 })
          .limit(1000)
          .populate("student", "fullName rollNumber githubUsername")
          .populate("repository", "name fullName")
          .lean();

        const formatted = issues.map((iss) => ({
          number: `#${iss.number}`,
          title: iss.title || "",
          author: iss.authorLogin || iss.student?.githubUsername || "",
          studentName: iss.student?.fullName || "",
          repository: iss.repository?.fullName || iss.repository?.name || "",
          state: iss.state || "open",
          labels: (iss.labels || []).join(", ") || "None",
          comments: iss.commentsCount || 0,
          createdAt: iss.createdAt ? new Date(iss.createdAt).toISOString() : "",
          closedAt: iss.closedAt ? new Date(iss.closedAt).toISOString() : "—",
        }));

        return {
          title: "Issue Tracking & Bug Reports",
          filename: `issues_log_${Date.now()}`,
          columns: [
            { key: "number", header: "Issue #", width: 10 },
            { key: "title", header: "Title", width: 35 },
            { key: "author", header: "Author", width: 18 },
            { key: "studentName", header: "Student", width: 22 },
            { key: "repository", header: "Repository", width: 25 },
            { key: "state", header: "Status", width: 12 },
            { key: "labels", header: "Labels", width: 25 },
            { key: "comments", header: "Comments", width: 12 },
            { key: "createdAt", header: "Created At", width: 22 },
            { key: "closedAt", header: "Closed At", width: 22 },
          ],
          rows: formatted,
        };
      }

      case "pullRequests":
      case "pull_requests":
      case "prs": {
        const query = {};
        if (filters.search) {
          const s = filters.search.trim();
          query.$or = [
            { title: { $regex: s, $options: "i" } },
            { authorLogin: { $regex: s, $options: "i" } },
          ];
        }
        if (filters.studentId && filters.studentId !== "all") {
          query.student = filters.studentId;
        }
        if (filters.repositoryId && filters.repositoryId !== "all") {
          query.repository = filters.repositoryId;
        }
        if (filters.status && filters.status !== "all") {
          const st = filters.status.toLowerCase();
          if (st === "merged") {
            query.$or = [{ status: "merged" }, { merged: true }];
          } else if (st === "closed") {
            query.state = "closed";
            query.merged = { $ne: true };
          } else if (st === "open") {
            query.state = "open";
            query.merged = { $ne: true };
          }
        }

        const prs = await PullRequest.find(query)
          .sort({ createdAt: -1 })
          .limit(1000)
          .populate("student", "fullName rollNumber githubUsername")
          .populate("repository", "name fullName")
          .populate("reviewers.student", "fullName rollNumber githubUsername")
          .lean();

        const formatted = prs.map((pr) => {
          const reviewerNames = (pr.reviewers || [])
            .map((r) => r.student?.fullName || r.login)
            .filter(Boolean)
            .join(", ") || "No reviewer";

          return {
            number: `#${pr.number}`,
            title: pr.title || "",
            author: pr.authorLogin || pr.student?.githubUsername || "",
            studentName: pr.student?.fullName || "",
            repository: pr.repository?.fullName || pr.repository?.name || "",
            status: pr.merged || pr.status === "merged" ? "merged" : pr.state === "closed" ? "closed" : "open",
            reviewers: reviewerNames,
            additions: pr.additions || 0,
            deletions: pr.deletions || 0,
            createdAt: pr.createdAt ? new Date(pr.createdAt).toISOString() : "",
            mergedAt: pr.mergedAt ? new Date(pr.mergedAt).toISOString() : "—",
          };
        });

        return {
          title: "Pull Requests Analysis",
          filename: `pull_requests_${Date.now()}`,
          columns: [
            { key: "number", header: "PR #", width: 8 },
            { key: "title", header: "Title", width: 35 },
            { key: "author", header: "Author", width: 18 },
            { key: "studentName", header: "Student", width: 22 },
            { key: "repository", header: "Repository", width: 25 },
            { key: "status", header: "Status", width: 12 },
            { key: "reviewers", header: "Reviewer(s)", width: 25 },
            { key: "additions", header: "Additions", width: 10 },
            { key: "deletions", header: "Deletions", width: 10 },
            { key: "createdAt", header: "Created At", width: 22 },
            { key: "mergedAt", header: "Merged At", width: 22 },
          ],
          rows: formatted,
        };
      }

      case "issues": {
        const query = {};
        if (filters.search) {
          const s = filters.search.trim();
          query.$or = [
            { title: { $regex: s, $options: "i" } },
            { authorLogin: { $regex: s, $options: "i" } },
          ];
        }
        if (filters.studentId && filters.studentId !== "all") {
          query.student = filters.studentId;
        }
        if (filters.repositoryId && filters.repositoryId !== "all") {
          query.repository = filters.repositoryId;
        }
        if (filters.state && filters.state !== "all") {
          query.state = filters.state.toLowerCase();
        }
        if (filters.label && filters.label !== "all") {
          query.labels = filters.label;
        }

        const issues = await Issue.find(query)
          .sort({ createdAt: -1 })
          .limit(1000)
          .populate("student", "fullName rollNumber githubUsername")
          .populate("repository", "name fullName")
          .lean();

        const formatted = issues.map((iss) => ({
          number: `#${iss.number}`,
          title: iss.title || "",
          author: iss.authorLogin || iss.student?.githubUsername || "",
          studentName: iss.student?.fullName || "",
          repository: iss.repository?.fullName || iss.repository?.name || "",
          state: iss.state || "open",
          labels: (iss.labels || []).join(", ") || "None",
          comments: iss.commentsCount || 0,
          createdAt: iss.createdAt ? new Date(iss.createdAt).toISOString() : "",
          closedAt: iss.closedAt ? new Date(iss.closedAt).toISOString() : "—",
        }));

        return {
          title: "Issue Tracking & Bug Reports",
          filename: `issues_log_${Date.now()}`,
          columns: [
            { key: "number", header: "Issue #", width: 10 },
            { key: "title", header: "Title", width: 35 },
            { key: "author", header: "Author", width: 18 },
            { key: "studentName", header: "Student", width: 22 },
            { key: "repository", header: "Repository", width: 25 },
            { key: "state", header: "Status", width: 12 },
            { key: "labels", header: "Labels", width: 25 },
            { key: "comments", header: "Comments", width: 12 },
            { key: "createdAt", header: "Created At", width: 22 },
            { key: "closedAt", header: "Closed At", width: 22 },
          ],
          rows: formatted,
        };
      }

      default:
        throw new Error(`Unsupported export type: ${type}`);
    }
  }

  generateCsv(data) {
    const headers = data.columns.map((c) => escapeCsv(c.header)).join(",");
    const rows = data.rows.map((row) =>
      data.columns.map((c) => escapeCsv(row[c.key] ?? "")).join(",")
    );
    return [headers, ...rows].join("\r\n");
  }

  async generateXlsx(data) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Campus Tracer";
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet(data.title.substring(0, 31));

    worksheet.columns = data.columns.map((col) => ({
      header: col.header,
      key: col.key,
      width: col.width || 18,
    }));

    // Header styling
    worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    worksheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFC8102E" },
    };
    worksheet.getRow(1).height = 24;
    worksheet.getRow(1).alignment = { vertical: "middle" };

    data.rows.forEach((item) => {
      worksheet.addRow(item);
    });

    return await workbook.xlsx.writeBuffer();
  }

  generatePdf(data) {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ margin: 36, size: "A4", layout: "landscape" });
        const buffers = [];

        doc.on("data", (chunk) => buffers.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(buffers)));
        doc.on("error", (err) => reject(err));

        // Title and Header
        doc.fillColor("#c8102e").fontSize(18).text(data.title, 36, 36);
        doc
          .fillColor("#666666")
          .fontSize(9)
          .text(
            `Generated by Campus Tracer • ${new Date().toLocaleString()}`,
            36,
            58
          );

        // Simple table
        let y = 80;
        const colWidth = Math.floor((doc.page.width - 72) / data.columns.length);

        // Table Header
        doc.rect(36, y, doc.page.width - 72, 20).fill("#c8102e");
        data.columns.forEach((col, i) => {
          doc
            .fillColor("#ffffff")
            .fontSize(8)
            .text(col.header, 38 + i * colWidth, y + 5, {
              width: colWidth - 4,
              ellipsis: true,
            });
        });

        y += 20;

        // Table Rows
        data.rows.slice(0, 200).forEach((row, rowIdx) => {
          if (y > doc.page.height - 40) {
            doc.addPage({ margin: 36, size: "A4", layout: "landscape" });
            y = 36;
          }

          if (rowIdx % 2 === 0) {
            doc.rect(36, y, doc.page.width - 72, 16).fill("#f8f8f8");
          }

          data.columns.forEach((col, i) => {
            const val = row[col.key] !== undefined && row[col.key] !== null ? String(row[col.key]) : "";
            doc
              .fillColor("#222222")
              .fontSize(7)
              .text(val, 38 + i * colWidth, y + 4, {
                width: colWidth - 4,
                ellipsis: true,
              });
          });

          y += 16;
        });

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }
}

export const exportService = new ExportService();
