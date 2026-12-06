import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";
import { expirePendingOrders } from "../services/orders.js";
import { asyncHandler, ApiError } from "../utils/errors.js";

const router = Router();

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

router.post(
  "/expire-orders",
  asyncHandler(async (req, res) => {
    if (!safeEqual(req.get("x-cron-secret") || "", env.CRON_SECRET)) {
      throw ApiError.unauthorized("Invalid cron secret");
    }
    const expired = await expirePendingOrders();
    res.json({ ok: true, expired });
  })
);

export default router;
