import { ApiError } from "../utils/ApiError.js";
import { Staff } from "../models/Staff.js";
import { AuditLog } from "../models/AuditLog.js";

/**
 * Ensures a request is authenticated
 */
export const requireAuth = (req, res, next) => {
  if (!req.user) {
    return next(new ApiError(401, "Authentication required. Please log in."));
  }
  next();
};

/**
 * Enforces role-based access control.
 * Re-checks role from database on every staff request.
 * Logs forbidden attempts to AuditLog.
 */
export const requireRole = (...roles) => {
  return async (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, "Authentication required. Please log in."));
    }

    let currentRole = req.user.role;

    // Fresh database role re-verification on every staff request
    if (req.userType === "staff" || req.user.constructor.modelName === "Staff") {
      try {
        const freshStaff = await Staff.findById(req.user._id).select("role isActive");
        if (!freshStaff || !freshStaff.isActive) {
          return next(
            new ApiError(403, "Staff account has been deactivated or removed.")
          );
        }
        currentRole = freshStaff.role;
        req.user.role = freshStaff.role;
      } catch (err) {
        return next(new ApiError(500, "Failed to verify staff permissions."));
      }
    }

    if (!roles.includes(currentRole)) {
      try {
        await AuditLog.create({
          actorId: req.user._id,
          actorRole: currentRole,
          action: "ACCESS_DENIED_ROLE",
          targetType: "Route",
          targetId: req.originalUrl,
          details: {
            requiredRoles: roles,
            userRole: currentRole,
            method: req.method,
          },
          ipAddress: req.ip || "",
          userAgent: req.get("user-agent") || "",
        });
      } catch (_) {
        // Best-effort audit logging
      }

      return next(
        new ApiError(
          403,
          `Access forbidden: Role '${currentRole}' is not authorized to access this resource.`
        )
      );
    }

    if (currentRole === "student" && req.user.status === "pending") {
      return next(
        new ApiError(403, "Your account is awaiting administrator approval.")
      );
    }

    next();
  };
};

export const authorizeRoles = requireRole;

/**
 * Enforces owner-only access for students or full access for staff (admin/faculty).
 * Logs forbidden cross-student access attempts to AuditLog.
 */
export const ownerOrStaff = (paramKey = "id") => {
  return async (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, "Authentication required."));
    }

    const currentRole = req.user.role;
    const isStaff = currentRole === "admin" || currentRole === "faculty";
    if (isStaff) {
      return next();
    }

    const targetId =
      req.params[paramKey] || req.params.studentId || req.params.id;
    const isSelf =
      targetId &&
      (req.user._id.toString() === targetId.toString() ||
        (req.user.username &&
          req.user.username.toLowerCase() === targetId.toLowerCase()));

    if (!isSelf) {
      try {
        await AuditLog.create({
          actorId: req.user._id,
          actorRole: currentRole,
          action: "ACCESS_DENIED_OWNER",
          targetType: "Student",
          targetId: targetId || "unknown",
          details: {
            attemptedUrl: req.originalUrl,
            message: "Student blocked from viewing or managing another student's data.",
          },
          ipAddress: req.ip || "",
          userAgent: req.get("user-agent") || "",
        });
      } catch (_) {
        // Best-effort audit logging
      }

      return next(
        new ApiError(
          403,
          "Access forbidden: Students can only view or manage their own data."
        )
      );
    }

    next();
  };
};

export const enforceSelfOrPrivileged = ownerOrStaff;

/**
 * Strictly restricts `/me` endpoints to the authenticated student's own record.
 */
export const enforceMeOnly = (req, res, next) => {
  if (!req.user) {
    return next(new ApiError(401, "Authentication required."));
  }
  if (req.user.role !== "student") {
    return next(new ApiError(403, "Student profile access required."));
  }
  if (req.user.status === "pending") {
    return next(new ApiError(403, "Your account is awaiting administrator approval."));
  }
  req.params.id = req.user._id.toString();
  next();
};
