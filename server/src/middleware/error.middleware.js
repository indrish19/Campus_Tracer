import { ApiError } from "../utils/ApiError.js";
import { logger } from "../utils/logger.js";
import { env } from "../config/env.js";

export const errorMiddleware = (err, req, res, next) => {
  let error = err;

  if (!(error instanceof ApiError)) {
    const isZod = error.name === "ZodError";
    const zodIssues = isZod ? error.issues || error.errors || [] : [];
    const statusCode =
      error.statusCode ||
      (error.name === "ValidationError" || isZod ? 400 : 500);
    const message = isZod
      ? zodIssues.map((e) => e.message).filter(Boolean).join(", ") || "Validation failed"
      : error.message || "Internal Server Error";
    const errList = zodIssues.length > 0 ? zodIssues : error.errors || [];
    error = new ApiError(statusCode, message, errList, err.stack);
  }

  logger.error(error.message, {
    path: req.originalUrl,
    method: req.method,
    statusCode: error.statusCode,
  });

  const response = {
    success: false,
    message: error.message,
    ...(error.errors && error.errors.length > 0 ? { errors: error.errors } : {}),
    ...(env.isDevelopment ? { stack: error.stack } : {}),
  };

  return res.status(error.statusCode).json(response);
};
