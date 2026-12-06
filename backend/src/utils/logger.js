import pino from "pino";
import { isProd } from "../config/env.js";

/**
 * Structured logger with PII/secret redaction. Never logs tokens, cookies,
 * passwords or full personal details.
 */
export const logger = pino({
  level: isProd ? "info" : "debug",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers['set-cookie']",
      "password",
      "*.password",
      "token",
      "*.token",
      "secret",
      "*.secret",
      "email",
      "*.email",
      "phone",
      "*.phone",
    ],
    censor: "[redacted]",
  },
  base: undefined,
});
