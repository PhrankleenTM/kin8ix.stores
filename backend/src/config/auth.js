import { betterAuth } from "better-auth";
import { pool } from "./db.js";
import { env, siteOrigin, isProd } from "./env.js";
import { sendVerificationEmail, sendPasswordResetEmail } from "../services/emails.js";
import { logger } from "../utils/logger.js";

/**
 * Better Auth runs inside the Express API and stores its tables (`user`,
 * `session`, `account`, `verification`) in Neon Postgres. A pg Pool is passed
 * directly; Better Auth uses its Kysely Postgres adapter.
 *
 * Sessions are httpOnly, Secure in production and SameSite=Lax by default.
 * Email verification is required before checkout and admin access.
 */
export const auth = betterAuth({
  appName: "Kin8ix E-Commerce",
  database: pool,
  secret: env.BETTER_AUTH_SECRET,
  baseURL: siteOrigin,
  basePath: "/api/auth",
  trustedOrigins: [siteOrigin],
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh once per day of activity
    cookieCache: { enabled: false },
  },
  advanced: {
    useSecureCookies: isProd,
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: true,
    autoSignIn: false,
    sendResetPassword: async ({ user, url }) => {
      await sendPasswordResetEmail({ to: user.email, name: user.name, url });
    },
    resetPasswordTokenExpiresIn: 60 * 60, // 1 hour
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerificationEmail({ to: user.email, name: user.name, url });
    },
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
  },
  databaseHooks: {
    user: {
      create: {
        // Create the application `profiles` row immediately after signup.
        after: async (user) => {
          try {
            await pool.query(
              `INSERT INTO profiles (user_id, full_name, role)
               VALUES ($1, $2, 'customer')
               ON CONFLICT (user_id) DO NOTHING`,
              [user.id, user.name || ""]
            );
          } catch (err) {
            logger.error({ err }, "Failed to create profile row");
          }
        },
      },
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
  },
});
