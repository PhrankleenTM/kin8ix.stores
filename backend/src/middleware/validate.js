import { ApiError } from "../utils/errors.js";

/**
 * Validate and strip a request against zod schemas.
 * Rejects unknown fields because every schema is `.strict()`.
 *
 * @param {{ body?: import('zod').ZodTypeAny, query?: import('zod').ZodTypeAny, params?: import('zod').ZodTypeAny }} schemas
 */
export function validate(schemas) {
  return (req, _res, next) => {
    try {
      if (schemas.params) {
        const parsed = schemas.params.safeParse(req.params);
        if (!parsed.success) throw toApiError(parsed.error, "params");
        req.params = parsed.data;
      }
      if (schemas.query) {
        const parsed = schemas.query.safeParse(req.query);
        if (!parsed.success) throw toApiError(parsed.error, "query");
        // Express 5 makes req.query a getter; assign to a dedicated property.
        req.validatedQuery = parsed.data;
      }
      if (schemas.body) {
        const parsed = schemas.body.safeParse(req.body);
        if (!parsed.success) throw toApiError(parsed.error, "body");
        req.body = parsed.data;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

function toApiError(zodError, where) {
  const details = zodError.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
  return new ApiError(400, "validation_error", `Invalid ${where}`, details);
}
