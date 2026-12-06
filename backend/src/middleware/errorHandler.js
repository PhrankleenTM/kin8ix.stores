import { ApiError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import { isProd } from "../config/env.js";

/** 404 fallback for unknown API routes. */
export function notFoundHandler(_req, _res, next) {
  next(ApiError.notFound("Endpoint not found"));
}

/**
 * Central error handler. Never leaks stack traces, SQL or internal details in
 * production. All errors are logged server-side with the request id.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let status = err.status || 500;
  let code = err.code || "internal_error";
  let message = err.message || "Something went wrong";
  let details = err.details;

  // Zod errors that bypassed validate()
  if (err.name === "ZodError") {
    status = 400;
    code = "validation_error";
    message = "Invalid request";
    details = err.issues?.map((i) => ({ path: i.path.join("."), message: i.message }));
  }

  // Postgres errors -> safe messages
  if (err.code === "23505") {
    status = 409;
    code = "conflict";
    message = "That value is already in use";
    details = undefined;
  } else if (err.code === "23503") {
    status = 409;
    code = "conflict";
    message = "This item is linked to other records";
    details = undefined;
  } else if (err.code === "22P02" || err.code === "23514") {
    status = 400;
    code = "bad_request";
    message = "Invalid input";
    details = undefined;
  } else if (typeof err.code === "string" && err.code.startsWith("23")) {
    if (status === 500) {
      status = 400;
      code = "bad_request";
      message = "Invalid input";
    }
  }

  // Malformed JSON body from express.json()
  if (err.type === "entity.parse.failed") {
    status = 400;
    code = "bad_request";
    message = "Malformed JSON body";
  }

  if (status >= 500) {
    logger.error({ err, path: req.originalUrl, reqId: req.id }, "Unhandled server error");
  } else {
    logger.warn({ path: req.originalUrl, status, code, reqId: req.id }, "Request rejected");
  }

  if (status >= 500 && isProd) {
    message = "Something went wrong. Please try again.";
  }

  const payload = { error: { code, message } };
  if (details) payload.error.details = details;
  if (req.id) payload.error.requestId = req.id;

  res.status(status).json(payload);
}
