import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../config/auth.js";
import { pool } from "../config/db.js";
import { ApiError } from "../utils/errors.js";

/**
 * Resolve the Better Auth session and the application profile in one place.
 * Returns null when there is no valid session.
 */
export async function getSessionProfile(req) {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  });
  if (!session?.user) return null;

  const { rows } = await pool.query(
    `SELECT p.full_name, p.phone, p.role, p.is_disabled, p.avatar_url
       FROM profiles p
      WHERE p.user_id = $1`,
    [session.user.id]
  );
  const profile = rows[0];
  // A missing profile row means the account was not fully provisioned.
  if (!profile) return null;

  return {
    session,
    user: {
      id: session.user.id,
      email: session.user.email,
      name: profile.full_name || session.user.name,
      emailVerified: Boolean(session.user.emailVerified),
      role: profile.role,
      isDisabled: profile.is_disabled,
      phone: profile.phone,
      avatarUrl: profile.avatar_url,
    },
  };
}

/** Attach the authenticated, enabled user to req.user, or reject with 401. */
export async function requireAuth(req, _res, next) {
  try {
    const result = await getSessionProfile(req);
    if (!result) throw ApiError.unauthorized();
    if (result.user.isDisabled) throw ApiError.forbidden("This account is disabled");
    req.user = result.user;
    req.session = result.session;
    next();
  } catch (err) {
    next(err);
  }
}

/** Require a verified email (used by checkout and admin). */
export function requireVerifiedEmail(req, _res, next) {
  if (!req.user?.emailVerified) {
    return next(ApiError.forbidden("Please verify your email address first"));
  }
  next();
}

/** Require an admin/super_admin role and a verified email. */
export async function requireAdmin(req, _res, next) {
  try {
    const result = await getSessionProfile(req);
    if (!result) throw ApiError.unauthorized();
    if (result.user.isDisabled) throw ApiError.forbidden("This account is disabled");
    if (!result.user.emailVerified) throw ApiError.forbidden("Please verify your email first");
    if (result.user.role !== "admin" && result.user.role !== "super_admin") {
      throw ApiError.forbidden();
    }
    req.user = result.user;
    req.session = result.session;
    next();
  } catch (err) {
    next(err);
  }
}

/** Require the super_admin role. */
export async function requireSuperAdmin(req, _res, next) {
  try {
    const result = await getSessionProfile(req);
    if (!result) throw ApiError.unauthorized();
    if (result.user.isDisabled) throw ApiError.forbidden("This account is disabled");
    if (!result.user.emailVerified) throw ApiError.forbidden("Please verify your email first");
    if (result.user.role !== "super_admin") throw ApiError.forbidden();
    req.user = result.user;
    req.session = result.session;
    next();
  } catch (err) {
    next(err);
  }
}
