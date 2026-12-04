import { Router } from "express";
import * as adminController from "./admin.controller.js";
import { authMiddleware } from "../../middleware/auth.middleware.js";
import { authorizeRoles } from "../../middleware/role.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";

const router = Router();

// Protect all admin endpoints with authentication
router.use(authMiddleware);

// GET /api/admin/dashboard - Faculty / Coordinator overview dashboard
router.get(
  "/dashboard",
  authorizeRoles("faculty", "coordinator", "admin"),
  adminController.getDashboard
);

// GET /api/admin/overview - Overview alias for faculty/admin
router.get(
  "/overview",
  authorizeRoles("faculty", "coordinator", "admin"),
  adminController.getOverview
);

// GET /api/admin/inactive-students - List inactive students
router.get(
  "/inactive-students",
  authorizeRoles("faculty", "coordinator", "admin"),
  adminController.getInactiveStudents
);

// GET /api/admin/students - List & search students
router.get(
  "/students",
  authorizeRoles("faculty", "coordinator", "admin"),
  adminController.getStudents
);

// GET /api/admin/students/:id - Get student details (Faculty / Coordinator / Admin)
router.get(
  "/students/:id",
  authorizeRoles("faculty", "coordinator", "admin"),
  adminController.getStudentById
);

// PATCH /api/admin/students/:id - Edit student details (Admin only)
router.patch(
  "/students/:id",
  authorizeRoles("admin"),
  adminController.editStudent
);

// PATCH /api/admin/students/:id/role - Update student role (Admin only with AuditLog)
router.patch(
  "/students/:id/role",
  authorizeRoles("admin"),
  validate({ role: { required: true, type: "string" } }),
  adminController.updateRole
);

// PATCH /api/admin/students/:id/status - Activate/Deactivate student (Admin only with AuditLog)
router.patch(
  "/students/:id/status",
  authorizeRoles("admin"),
  adminController.updateStatus
);

// DELETE /api/admin/students/:id - Soft-delete or purge student (Admin only)
router.delete(
  "/students/:id",
  authorizeRoles("admin"),
  adminController.deleteStudent
);

// POST /api/admin/students/:id/sync - Trigger re-sync with cooldown (Admin only)
router.post(
  "/students/:id/sync",
  authorizeRoles("admin"),
  adminController.syncStudent
);

// POST /api/admin/students/import - CSV bulk import (Admin only)
router.post(
  "/students/import",
  authorizeRoles("admin"),
  adminController.importStudents
);

// GET /api/admin/faculty - List faculty members (Admin only)
router.get(
  "/faculty",
  authorizeRoles("admin"),
  adminController.listFaculty
);

// POST /api/admin/faculty - Create faculty account (Admin only)
router.post(
  "/faculty",
  authorizeRoles("admin"),
  adminController.createFaculty
);

// PATCH /api/admin/faculty/:id/status - Toggle faculty status (Admin only)
router.patch(
  "/faculty/:id/status",
  authorizeRoles("admin"),
  adminController.updateFacultyStatus
);

// DELETE /api/admin/faculty/:id - Delete faculty account (Admin only)
router.delete(
  "/faculty/:id",
  authorizeRoles("admin"),
  adminController.deleteFaculty
);

// GET /api/admin/audit-logs - List audit logs (Admin only)
router.get(
  "/audit-logs",
  authorizeRoles("admin"),
  adminController.getAuditLogs
);

// POST /api/admin/students - Register student (Admin only)
router.post(
  "/students",
  authorizeRoles("admin"),
  adminController.registerStudent
);

// POST /api/admin/students/bulk-action - Bulk actions (Admin only)
router.post(
  "/students/bulk-action",
  authorizeRoles("admin"),
  adminController.bulkStudentAction
);

// PATCH /api/admin/students/:id/approve - Approve pending student (Admin only)
router.patch(
  "/students/:id/approve",
  authorizeRoles("admin"),
  adminController.approveStudent
);

// POST /api/admin/students/:id/notes - Add faculty note (Staff)
router.post(
  "/students/:id/notes",
  authorizeRoles("faculty", "coordinator", "admin"),
  adminController.addStudentNote
);

// GET /api/admin/alerts - Inactivity & failed-sync alerts (Staff)
router.get(
  "/alerts",
  authorizeRoles("faculty", "coordinator", "admin"),
  adminController.getAlerts
);

// Sync Manager endpoints (Admin / Faculty)
router.get(
  "/sync/overview",
  authorizeRoles("faculty", "coordinator", "admin"),
  adminController.getSyncOverview
);
router.post(
  "/sync/retry-failed",
  authorizeRoles("admin"),
  adminController.retryFailedSyncs
);

// Platform Settings endpoints (Admin only)
router.get(
  "/settings",
  authorizeRoles("admin"),
  adminController.getSettings
);
router.patch(
  "/settings",
  authorizeRoles("admin"),
  adminController.updateSettings
);

export default router;
