/**
 * Typed application error. The central error handler converts this into a safe
 * JSON response; stack traces and SQL are never leaked in production.
 */
export class ApiError extends Error {
  /**
   * @param {number} status HTTP status code
   * @param {string} code machine-readable code
   * @param {string} message safe user-facing message
   * @param {unknown} [details] optional non-sensitive details
   */
  constructor(status, code, message, details) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message = "Invalid request", details) {
    return new ApiError(400, "bad_request", message, details);
  }
  static unauthorized(message = "Authentication required") {
    return new ApiError(401, "unauthorized", message);
  }
  static forbidden(message = "You do not have permission to do that") {
    return new ApiError(403, "forbidden", message);
  }
  static notFound(message = "Not found") {
    return new ApiError(404, "not_found", message);
  }
  static conflict(message = "Conflict", details) {
    return new ApiError(409, "conflict", message, details);
  }
  static tooMany(message = "Too many requests, please slow down") {
    return new ApiError(429, "rate_limited", message);
  }
  static internal(message = "Something went wrong") {
    return new ApiError(500, "internal_error", message);
  }
}

/** Wrap an async Express handler so rejected promises reach the error handler. */
export function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
