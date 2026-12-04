import { studentsService } from "./students.service.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

export class StudentsController {
  /**
   * GET /api/students
   * List students with filtering and pagination
   */
  getStudents = asyncHandler(async (req, res) => {
    const {
      search,
      department,
      batch,
      section,
      role,
      isActive,
      page,
      limit,
      sortBy,
      sortOrder,
    } = req.query;

    const result = await studentsService.listStudents({
      search,
      department,
      batch,
      section,
      role,
      isActive,
      page,
      limit,
      sortBy,
      sortOrder,
    });

    return new ApiResponse(
      200,
      "Students directory fetched successfully",
      result
    ).send(res);
  });

  /**
   * GET /api/students/:id
   * Get single student profile by ID
   */
  getStudentById = asyncHandler(async (req, res) => {
    const student = await studentsService.getStudentById(req.params.id);

    return new ApiResponse(
      200,
      "Student profile retrieved successfully",
      student
    ).send(res);
  });

  /**
   * PATCH /api/students/:id
   * Update student profile fields
   */
  updateStudent = asyncHandler(async (req, res) => {
    const updatedStudent = await studentsService.updateStudentProfile(
      req.params.id,
      req.body,
      req.user
    );

    return new ApiResponse(
      200,
      "Student profile updated successfully",
      updatedStudent
    ).send(res);
  });

  /**
   * GET /api/students/:id/activity
   * Get comprehensive student activity and developer profile
   */
  getStudentActivity = asyncHandler(async (req, res) => {
    const activity = await studentsService.getStudentActivity(req.params.id);

    return new ApiResponse(
      200,
      "Student developer activity retrieved successfully",
      activity
    ).send(res);
  });

  /**
   * DELETE /api/students/:id
   * Deactivate a student account (admin or faculty only)
   */
  deleteStudent = asyncHandler(async (req, res) => {
    const deactivatedStudent = await studentsService.deactivateStudent(
      req.params.id
    );

    return new ApiResponse(
      200,
      "Student account deactivated successfully",
      deactivatedStudent
    ).send(res);
  });

  /**
   * GET /api/students/passport
   * Privacy data passport showing collected telemetry and visibility
   */
  getDataPassport = asyncHandler(async (req, res) => {
    const passport = await studentsService.getDataPassport(req.user._id);
    return new ApiResponse(
      200,
      "Data passport retrieved successfully",
      passport
    ).send(res);
  });

  /**
   * GET /api/students/export-data
   * Download JSON dump of all student data
   */
  exportData = asyncHandler(async (req, res) => {
    const dump = await studentsService.exportData(req.user._id);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="campus-data-${req.user.rollNumber || "student"}.json"`
    );
    res.setHeader("Content-Type", "application/json");
    return res.status(200).json(dump);
  });

  /**
   * DELETE /api/students/delete-data
   * Purge student telemetry data
   */
  deleteData = asyncHandler(async (req, res) => {
    const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
    const result = await studentsService.deleteData(
      req.user._id,
      req.user,
      reqMeta
    );
    return new ApiResponse(200, result.message, result.deleted).send(res);
  });

  /**
   * GET /api/students/:id/profile
   * Role-checked profile inspection with faculty audit logging
   */
  getStudentProfile = asyncHandler(async (req, res) => {
    const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
    const profile = await studentsService.getStudentProfileWithAudit(
      req.params.id,
      req.user,
      reqMeta
    );
    return new ApiResponse(
      200,
      "Student profile retrieved successfully",
      profile
    ).send(res);
  });

  getMyDashboard = asyncHandler(async (req, res) => {
    const data = await studentsService.getMyDashboard(req.user._id);
    return new ApiResponse(200, "Student dashboard retrieved successfully", data).send(res);
  });

  getMyAchievements = asyncHandler(async (req, res) => {
    const data = await studentsService.getMyAchievements(req.user._id);
    return new ApiResponse(200, "Achievements retrieved successfully", data).send(res);
  });

  updateMyPreferences = asyncHandler(async (req, res) => {
    const updated = await studentsService.updateMyPreferences(req.user._id, req.body || {});
    return new ApiResponse(200, "Preferences updated successfully", updated).send(res);
  });

  deleteMyAccount = asyncHandler(async (req, res) => {
    const reqMeta = { ip: req.ip, userAgent: req.get("user-agent") };
    const result = await studentsService.deleteMyAccount(req.user._id, reqMeta);
    res.clearCookie("token");
    res.clearCookie("refreshToken");
    return new ApiResponse(200, result.message, result).send(res);
  });
}

export const studentsController = new StudentsController();
