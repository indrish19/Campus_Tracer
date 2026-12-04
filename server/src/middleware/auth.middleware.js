import jwt from "jsonwebtoken";
import { ApiError } from "../utils/ApiError.js";
import { env } from "../config/env.js";
import { Student } from "../models/Student.js";
import { Staff } from "../models/Staff.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const authMiddleware = asyncHandler(async (req, res, next) => {
  let token = req.cookies?.token || req.cookies?.accessToken;

  const authHeader = req.headers.authorization;
  if (!token && authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.split(" ")[1];
  }

  // If no access token, try refresh token cookie
  if (!token) {
    const refreshToken = req.cookies?.refreshToken;
    if (refreshToken) {
      try {
        const decodedRefresh = jwt.verify(refreshToken, env.JWT_SECRET);
        let user;
        let isStaff = decodedRefresh.type === "staff";

        if (isStaff) {
          user = await Staff.findById(decodedRefresh.id);
        } else {
          user = await Student.findById(decodedRefresh.id);
          if (!user) {
            user = await Staff.findById(decodedRefresh.id);
            if (user) isStaff = true;
          }
        }

        if (
          user &&
          user.isActive &&
          (decodedRefresh.tokenVersion ?? 0) === (user.tokenVersion || 0) &&
          (isStaff || !user.deletedAt)
        ) {
          const newToken = user.generateAuthToken("15m");
          res.cookie("token", newToken, {
            httpOnly: true,
            secure: env.isProduction,
            sameSite: "lax",
            maxAge: 15 * 60 * 1000,
          });
          req.user = user;
          req.userType = isStaff ? "staff" : "student";
          req.token = newToken;
          return next();
        }
      } catch {
        // Fall through to 401
      }
    }
    throw new ApiError(401, "Authentication token is missing. Please log in.");
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    let user;
    let isStaff = decoded.type === "staff";

    if (isStaff) {
      user = await Staff.findById(decoded.id);
    } else {
      user = await Student.findById(decoded.id);
      if (!user) {
        user = await Staff.findById(decoded.id);
        if (user) isStaff = true;
      }
    }

    if (!user || (!isStaff && user.deletedAt)) {
      throw new ApiError(401, "User belonging to this token no longer exists.");
    }

    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion || 0)) {
      throw new ApiError(401, "Session has been signed out. Please log in again.");
    }

    if (!user.isActive || (!isStaff && (user.status === "suspended" || user.status === "inactive"))) {
      throw new ApiError(403, "User account has been deactivated.");
    }

    req.user = user;
    req.userType = isStaff ? "staff" : "student";
    req.token = token;
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      // Attempt silent refresh using refresh cookie
      const refreshToken = req.cookies?.refreshToken;
      if (refreshToken) {
        try {
          const decodedRefresh = jwt.verify(refreshToken, env.JWT_SECRET);
          let user;
          let isStaff = decodedRefresh.type === "staff";

          if (isStaff) {
            user = await Staff.findById(decodedRefresh.id);
          } else {
            user = await Student.findById(decodedRefresh.id);
            if (!user) {
              user = await Staff.findById(decodedRefresh.id);
              if (user) isStaff = true;
            }
          }

          if (
            user &&
            user.isActive &&
            (decodedRefresh.tokenVersion ?? 0) === (user.tokenVersion || 0) &&
            (isStaff || !user.deletedAt)
          ) {
            const newToken = user.generateAuthToken("15m");
            res.cookie("token", newToken, {
              httpOnly: true,
              secure: env.isProduction,
              sameSite: "lax",
              maxAge: 15 * 60 * 1000,
            });
            req.user = user;
            req.userType = isStaff ? "staff" : "student";
            req.token = newToken;
            return next();
          }
        } catch {
          // Fall through to 401
        }
      }
      throw new ApiError(401, "Session expired. Please log in again.");
    }
    throw new ApiError(401, err.message || "Invalid authentication token.");
  }
});
