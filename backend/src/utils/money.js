/**
 * Money helpers. All amounts are integer kobo in the DB/API.
 * 100 kobo = ₦1. Never use floating point for money.
 */

export function nairaToKobo(naira) {
  const num = Number(naira);
  if (!Number.isFinite(num) || num < 0) throw new Error("Invalid amount");
  return Math.round(num * 100);
}

export function koboToNaira(kobo) {
  return Number(kobo) / 100;
}

/** Format kobo as an NGN string, e.g. 125000000 -> "₦1,250,000". */
export function formatNaira(kobo) {
  const naira = koboToNaira(kobo);
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(naira);
}

/** Apply a coupon discount (kobo) with percent/fixed semantics and caps. */
export function computeCouponDiscount(coupon, subtotalKobo) {
  let discount = 0;
  if (coupon.type === "percent") {
    discount = Math.round((subtotalKobo * Number(coupon.value)) / 100);
  } else {
    // Fixed coupons store their amount in kobo (consistent with all money).
    discount = Math.round(Number(coupon.value));
  }
  if (coupon.max_discount_kobo != null) {
    discount = Math.min(discount, Number(coupon.max_discount_kobo));
  }
  // Never exceed the subtotal.
  discount = Math.min(discount, subtotalKobo);
  return Math.max(discount, 0);
}
