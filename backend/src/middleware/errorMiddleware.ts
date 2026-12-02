import type { Request, Response, NextFunction } from "express";
function notFound(req: Request, res: Response, next: NextFunction) {
  const error = new Error(`Route not found: ${req.originalUrl}`);
  res.status(404);
  next(error);
}

function errorHandler(error: Error & {status?: number; code?: string}, req: Request, res: Response, next: NextFunction) {
  const uploadError = error?.name === "MulterError";
  const statusCode = uploadError && error?.code === "LIMIT_FILE_SIZE"
    ? 413
    : res.statusCode && res.statusCode !== 200
      ? res.statusCode
      : error.status || (uploadError ? 400 : 500);

  res.status(statusCode).json({
    success: false,
    ...(statusCode === 415 ? { code: "unsupported_media" } : {}),
    message: uploadError && error?.code === "LIMIT_FILE_SIZE"
      ? "The uploaded media exceeds the 100 MB analysis limit."
      : error.message || "Something went wrong",
    stack: process.env.NODE_ENV === "production" ? undefined : error.stack,
  });
}

export {
  notFound,
  errorHandler,
};
