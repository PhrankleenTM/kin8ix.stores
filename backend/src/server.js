import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import compression from "compression";
import cors from "cors";
import pinoHttp from "pino-http";
import { toNodeHandler } from "better-auth/node";
import { env, isProd, siteOrigin } from "./config/env.js";
import { auth } from "./config/auth.js";
import { ensureConnection, closePool } from "./config/db.js";
import { logger } from "./utils/logger.js";
import { csrfProtection } from "./middleware/csrf.js";
import { globalLimiter } from "./middleware/rateLimits.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";
import { UPLOAD_STATIC_MAX_AGE, uploadDir } from "./services/storage.js";
import webhooksRoutes from "./routes/webhooks.js";
import apiRoutes from "./routes/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(__dirname, "../..");

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "https://challenges.cloudflare.com", "https://js.paystack.co"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: [
          "'self'",
          "data:",
          "https://res.cloudinary.com",
          ...(env.AWS_ENDPOINT_URL_S3 ? [new URL(env.AWS_ENDPOINT_URL_S3).origin] : []),
        ],
        connectSrc: [
          "'self'",
          "https://api.cloudinary.com",
          "https://challenges.cloudflare.com",
        ],
        frameSrc: ["https://challenges.cloudflare.com", "https://checkout.paystack.com"],
        fontSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(isProd ? { upgradeInsecureRequests: [] } : { upgradeInsecureRequests: null }),
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);
app.use(compression());
app.use(pinoHttp({ logger }));
app.use(cors({ origin: siteOrigin, credentials: true }));

// Webhooks need the raw body for HMAC verification, so they mount before JSON.
app.use("/api/webhooks", express.raw({ type: "application/json", limit: "1mb" }), webhooksRoutes);

app.use(express.json({ limit: "1mb" }));

// Better Auth handles its own paths, cookies and rate limits.
app.all("/api/auth/*", toNodeHandler(auth));

app.use(csrfProtection);
app.use("/api", globalLimiter, apiRoutes);
app.use("/api", notFoundHandler);

// Locally stored uploads (STORAGE_DRIVER=local). On Cloudinary this is unused.
app.use(
  "/uploads",
  express.static(uploadDir, { maxAge: UPLOAD_STATIC_MAX_AGE, immutable: isProd })
);

if (!isProd) {
  // Never expose the API source or secrets from the static site root.
  app.use((req, _res, next) => {
    if (req.path === "/backend" || req.path.startsWith("/backend/")) {
      return next("router");
    }
    next();
  });
  app.use(express.static(siteDir, { extensions: ["html"], dotfiles: "ignore" }));
}

app.use(notFoundHandler);
app.use(errorHandler);

await ensureConnection();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, "Kin8ix E-Commerce API listening");
});

async function shutdown(signal) {
  logger.info({ signal }, "Shutting down");
  server.close(async () => {
    try {
      await closePool();
    } finally {
      process.exit(0);
    }
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
