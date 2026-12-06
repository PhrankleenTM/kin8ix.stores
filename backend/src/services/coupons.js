import { pool } from "../config/db.js";
import { ApiError } from "../utils/errors.js";
import { computeCouponDiscount } from "../utils/money.js";

/**
 * Validate a coupon and compute the discount for a given subtotal.
 * Works with either the pooled `pool` or an in-transaction `client` so the
 * exact same rules apply for previews (POST /api/coupons/validate) and for
 * order creation. Read-only with respect to coupon usage counts.
 *
 * @param {object} opts
 * @param {import('pg').Pool | import('pg').PoolClient} opts.db
 * @param {string} opts.code
 * @param {number} opts.subtotalKobo
 * @param {string} opts.userId
 * @returns {Promise<{ coupon: object, discountKobo: number }>}
 */
export async function validateCoupon({ db = pool, code, subtotalKobo, userId }) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) throw ApiError.badRequest("Enter a coupon code");

  const { rows } = await db.query(`SELECT * FROM coupons WHERE code = $1`, [normalized]);
  const coupon = rows[0];
  if (!coupon) throw ApiError.badRequest("This coupon code is not valid");
  if (!coupon.is_active) throw ApiError.badRequest("This coupon is no longer active");

  const now = new Date();
  if (coupon.starts_at && new Date(coupon.starts_at) > now) {
    throw ApiError.badRequest("This coupon is not active yet");
  }
  if (coupon.ends_at && new Date(coupon.ends_at) < now) {
    throw ApiError.badRequest("This coupon has expired");
  }
  if (subtotalKobo < Number(coupon.min_order_kobo || 0)) {
    throw ApiError.badRequest("Your order does not meet the minimum for this coupon");
  }
  if (coupon.usage_limit != null && Number(coupon.used_count) >= Number(coupon.usage_limit)) {
    throw ApiError.badRequest("This coupon has reached its usage limit");
  }

  const perUser = coupon.per_user_limit == null ? 1 : Number(coupon.per_user_limit);
  if (perUser > 0 && userId) {
    const { rows: used } = await db.query(
      `SELECT COUNT(*)::int AS count FROM coupon_redemptions
        WHERE coupon_id = $1 AND user_id = $2`,
      [coupon.id, userId]
    );
    if (used[0].count >= perUser) {
      throw ApiError.badRequest("You have already used this coupon");
    }
  }

  const discountKobo = computeCouponDiscount(coupon, subtotalKobo);
  if (discountKobo <= 0) throw ApiError.badRequest("This coupon gives no discount on this order");

  return { coupon, discountKobo };
}
