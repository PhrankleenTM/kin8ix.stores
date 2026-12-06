import { env } from "../config/env.js";
import { logger } from "./logger.js";

/**
 * Verify a Cloudflare Turnstile token server-side.
 * In development, if the token is the Cloudflare test token or missing, we
 * still verify against Cloudflare (which accepts the always-pass test keys).
 *
 * @param {string|undefined} token
 * @param {string|undefined} remoteIp
 * @returns {Promise<boolean>}
 */
export async function verifyTurnstile(token, remoteIp) {
  if (!token) return false;
  try {
    const form = new URLSearchParams();
    form.set("secret", env.TURNSTILE_SECRET_KEY);
    form.set("response", token);
    if (remoteIp) form.set("remoteip", remoteIp);

    const res = await fetch(env.TURNSTILE_VERIFY_URL, {
      method: "POST",
      body: form,
    });
    const data = await res.json();
    return Boolean(data.success);
  } catch (err) {
    logger.error({ err }, "Turnstile verification failed");
    return false;
  }
}
