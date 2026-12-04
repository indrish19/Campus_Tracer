import { adminService } from "./admin.service.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

export const getDashboard = asyncHandler(async (req, res) => {
  const department = req.query.department || req.user.department || "CSE";
  const result = await adminService.getFacultyDashboard(department);
  return new ApiResponse(
    200,
    "Faculty dashboard summary retrieved successfully",
    result
  ).send(res);
});

export const getOverview = asyncHandler(async (req, res) => {
  const department = req.query.department || req.user.department || "CSE";
  const result = await adminService.getFacultyDashboard(department);
  return new ApiResponse(
    200,
    "Department overview retrieved successfully",
    result
  ).send(res);
});

export const getInactiveStudents = asyncHandler(async (req, res) => {
  const { department, days, page, limit } = req.query;
  const result = await adminService.getInactiveStudents({
    department: department || req.user.department,
    days: days ? parseInt(days, 10) : 14,
    page,
    limit,
  });
  return new ApiResponse(
    200,
    "Inactive students list retrieved successfully",
    result
  ).send(res);
});

export const getStudents = asyncHandler(async (req, res) => {
  const { department, batch, section, role, search, page, limit, status } = req.query;
  const deptFilter =
    department && department !== "all"
      ? department
      : req.user.role === "admin"
      ? null
      : department === "all"
      ? null
      : req.user.department;

  const result = await adminService.getStudents({
    department: deptFilter,
    batch,
    section,
    role,
    search,
    status,
    page,
    limit,
  });
  return new ApiResponse(
    200,
    "Students retrieved successfully",
    result
  ).send(res);
});

export const updateRole = asyncHandler(async (req, res) => {
  const { role } = req.body;
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const result = await adminService.updateStudentRole(
    req.params.id,
    role,
    req.user,
    reqMeta
  );
  return new ApiResponse(200, result.message, result.student).send(res);
});

export const updateStatus = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const student = await adminService.updateStudentStatus(
    req.params.id,
    req.body,
    req.user,
    reqMeta
  );
  return new ApiResponse(200, "Student status updated successfully", student).send(res);
});

export const getStudentById = asyncHandler(async (req, res) => {
  const student = await adminService.getStudentById(req.params.id);
  return new ApiResponse(200, "Student retrieved successfully", student).send(res);
});

export const editStudent = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const student = await adminService.editStudent(
    req.params.id,
    req.body,
    req.user,
    reqMeta
  );
  return new ApiResponse(200, "Student updated successfully", student).send(res);
});

export const deleteStudent = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const purge = req.query.purge === "true";
  const result = await adminService.deleteStudent(
    req.params.id,
    { purge },
    req.user,
    reqMeta
  );
  return new ApiResponse(200, result.message, result).send(res);
});

export const syncStudent = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const student = await adminService.syncStudent(
    req.params.id,
    req.user,
    reqMeta
  );
  return new ApiResponse(200, "Student sync triggered successfully", student).send(res);
});

export const createFaculty = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const faculty = await adminService.createFaculty(req.body, req.user, reqMeta);
  return new ApiResponse(201, "Faculty account created successfully", faculty).send(res);
});

export const registerStudent = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const student = await adminService.registerStudent(req.body, req.user, reqMeta);
  return new ApiResponse(201, "Student registered successfully", student).send(res);
});

export const getAuditLogs = asyncHandler(async (req, res) => {
  const { action, actorId, targetType, page, limit } = req.query;
  const result = await adminService.getAuditLogs({
    action,
    actorId,
    targetType,
    page,
    limit,
  });
  return new ApiResponse(
    200,
    "Audit logs retrieved successfully",
    result
  ).send(res);
});

export const listFaculty = asyncHandler(async (req, res) => {
  const { search, page, limit } = req.query;
  const result = await adminService.listFaculty({ search, page, limit });
  return new ApiResponse(200, "Faculty members retrieved successfully", result).send(res);
});

export const updateFacultyStatus = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const updated = await adminService.updateFacultyStatus(req.params.id, req.body, req.user, reqMeta);
  return new ApiResponse(200, "Faculty status updated successfully", updated).send(res);
});

export const deleteFaculty = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const result = await adminService.deleteFaculty(req.params.id, req.user, reqMeta);
  return new ApiResponse(200, result.message, result).send(res);
});

export const importStudents = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const { csvContent, rows, dryRun } = req.body;
  const report = await adminService.importStudents(
    { csvContent, rows, dryRun: dryRun !== false && dryRun !== "false" },
    req.user,
    reqMeta
  );
  return new ApiResponse(200, "CSV bulk import processed successfully", report).send(res);
});

export const approveStudent = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const student = await adminService.approveStudent(req.params.id, req.user, reqMeta);
  return new ApiResponse(200, "Student approved successfully", student).send(res);
});

export const bulkStudentAction = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const result = await adminService.bulkStudentAction(req.body, req.user, reqMeta);
  return new ApiResponse(200, "Bulk action completed", result).send(res);
});

export const addStudentNote = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const notes = await adminService.addStudentNote(req.params.id, req.body?.note, req.user, reqMeta);
  return new ApiResponse(201, "Faculty note added", notes).send(res);
});

export const getSettings = asyncHandler(async (req, res) => {
  const settings = await adminService.getSettings();
  return new ApiResponse(200, "Settings retrieved successfully", settings).send(res);
});

export const updateSettings = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const updated = await adminService.updateSettings(req.body, req.user, reqMeta);
  return new ApiResponse(200, "Settings updated successfully", updated).send(res);
});

export const getAlerts = asyncHandler(async (req, res) => {
  const { department, days } = req.query;
  const alerts = await adminService.getAlerts({ department, days });
  return new ApiResponse(200, "Alerts retrieved successfully", alerts).send(res);
});

export const getSyncOverview = asyncHandler(async (req, res) => {
  const overview = await adminService.getSyncOverview();
  return new ApiResponse(200, "Sync manager telemetry retrieved", overview).send(res);
});

export const retryFailedSyncs = asyncHandler(async (req, res) => {
  const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
  const result = await adminService.retryFailedSyncs(req.user, reqMeta);
  return new ApiResponse(200, "Failed syncs queued for retry", result).send(res);
});
