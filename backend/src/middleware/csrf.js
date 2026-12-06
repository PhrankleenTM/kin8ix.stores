import { siteOrigin } from "../config/env.js";
import { ApiError } from "../utils/errors.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const EXEMPT_PREFIXES = ["/api/webhooks", "/api/internal", "/api/auth"];

/**
 * CSRF defence for state-changing requests:
 *  (a) Origin or Referer must match the configured site origin, and
 *  (b) the custom header `X-Requested-With: fetch` must be present.
 * Webhook, internal cron and Better Auth routes have their own protections.
 */
export function csrfProtection(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (EXEMPT_PREFIXES.some((p) => req.path.startsWith(p))) return next();

  const origin = req.get("origin");
  const referer = req.get("referer");
  const originOk = origin ? normalize(origin) === siteOrigin : false;
  const refererOk = !origin && referer ? normalize(referer) === siteOrigin : false;

  if (!originOk && !refererOk) {
    return next(ApiError.forbidden("Request origin not allowed"));
  }
  if (req.get("x-requested-with") !== "fetch") {
    return next(ApiError.forbidden("Missing required request header"));
  }
  next();
}

function normalize(url) {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}
