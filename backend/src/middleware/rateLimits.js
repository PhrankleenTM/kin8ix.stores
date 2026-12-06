import rateLimit from "express-rate-limit";

const json = (message) => ({
  error: { code: "rate_limited", message },
});

/** Global limit: 300 requests / 15 minutes per IP. */
export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: json("Too many requests, please slow down and try again shortly."),
});

/** Strict limit for auth endpoints: 10 / 15 minutes per IP. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: json("Too many attempts. Please wait 15 minutes and try again."),
});

/** Public forms: contact, newsletter, order tracking. */
export const formsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: json("Too many submissions. Please try again later."),
});

/** Payments + order creation. */
export const paymentsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: json("Too many payment attempts. Please try again later."),
});
