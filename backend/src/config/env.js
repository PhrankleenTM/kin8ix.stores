import "dotenv/config";
import { z } from "zod";

/**
 * Environment validation. Every required variable is validated once at startup
 * and the process crashes with a clear (value-free) message if anything is
 * missing. Secret VALUES are never printed.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  SITE_ORIGIN: z.string().url(),
  DATABASE_URL: z.string().min(1),
  DATABASE_SSL: z.enum(["auto", "require", "disable"]).default("auto"),
  BETTER_AUTH_SECRET: z.string().min(16),
  STORAGE_DRIVER: z.enum(["local", "cloudinary", "s3"]).default("local"),
  UPLOAD_DIR: z.string().min(1).optional(),
  AWS_ACCESS_KEY_ID: z.string().min(1).optional(),
  AWS_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  AWS_ENDPOINT_URL_S3: z.string().url().optional(),
  AWS_REGION: z.string().min(1).optional(),
  S3_BUCKET: z.string().min(1).default("uploads"),
  CLOUDINARY_CLOUD_NAME: z.string().min(1).optional(),
  CLOUDINARY_API_KEY: z.string().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().min(1).optional(),
  PAYSTACK_SECRET_KEY: z.string().min(1),
  RESEND_API_KEY: z.string().min(1),
  EMAIL_FROM: z.string().min(3),
  TURNSTILE_SECRET_KEY: z.string().min(1),
  CRON_SECRET: z.string().min(8),
  TURNSTILE_VERIFY_URL: z
    .string()
    .url()
    .default("https://challenges.cloudflare.com/turnstile/v0/siteverify"),
});

const withRefinements = schema.superRefine((value, ctx) => {
  const required = {
    cloudinary: ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"],
    s3: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_ENDPOINT_URL_S3", "AWS_REGION"],
  }[value.STORAGE_DRIVER] || [];
  for (const key of required) {
    if (!value[key]) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `${key} is required when STORAGE_DRIVER=${value.STORAGE_DRIVER}`,
      });
    }
  }
});

const parsed = withRefinements.safeParse(process.env);

if (!parsed.success) {
  const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
  // eslint-disable-next-line no-console
  console.error(
    `[env] Invalid or missing environment variables: ${missing}. ` +
      "Copy backend/.env.example to backend/.env and fill every value."
  );
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";

// A single canonical origin (no trailing slash) used everywhere for trust.
export const siteOrigin = env.SITE_ORIGIN.replace(/\/+$/, "");
