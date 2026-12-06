import crypto from "node:crypto";
import { pool, withTransaction } from "../config/db.js";
import { env, siteOrigin } from "../config/env.js";
import { initializeTransaction, verifyTransaction } from "../config/paystack.js";
import { ApiError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import { sendPaymentReceived } from "./emails.js";

/**
 * Initialize a Paystack transaction for an owned pending_payment order.
 * Returns the authorization_url the browser should visit.
 */
export async function initPaystack({ userId, orderNumber }) {
  const { rows } = await pool.query(
    `SELECT * FROM orders WHERE order_number = $1 AND user_id = $2`,
    [orderNumber, userId]
  );
  const order = rows[0];
  if (!order) throw ApiError.notFound("Order not found");
  if (order.payment_method !== "paystack") {
    throw ApiError.badRequest("This order is not a card payment order");
  }
  if (order.payment_status === "paid") throw ApiError.badRequest("This order is already paid");
  if (order.status !== "pending_payment") {
    throw ApiError.badRequest("This order can no longer be paid");
  }
  if (order.expires_at && new Date(order.expires_at) < new Date()) {
    throw ApiError.badRequest("This order has expired");
  }

  const callbackUrl = `${siteOrigin}/order-success.html?order=${encodeURIComponent(
    order.order_number
  )}`;

  const init = await initializeTransaction({
    email: order.customer_email,
    amountKobo: Number(order.total_kobo),
    reference: order.order_number,
    callbackUrl,
    metadata: { order_id: order.id, order_number: order.order_number },
  });

  return { authorizationUrl: init.authorization_url, accessCode: init.access_code, reference: init.reference };
}

/** Constant-time signature check for the Paystack webhook. */
export function verifyPaystackSignature(rawBody, signature) {
  if (!signature) return false;
  const expected = crypto
    .createHmac("sha512", env.PAYSTACK_SECRET_KEY)
    .update(rawBody)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(String(signature), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Handle a verified `charge.success` event. Re-verifies with Paystack, checks
 * amount and currency, then marks the order paid idempotently.
 */
export async function handleChargeSuccess(event) {
  const reference = event?.data?.reference;
  if (!reference) return { ignored: true };

  const verified = await verifyTransaction(reference);
  if (verified.status !== "success") {
    logger.warn({ reference }, "Paystack verify not successful");
    return { ignored: true };
  }

  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT * FROM orders WHERE order_number = $1 FOR UPDATE`,
      [reference]
    );
    const order = rows[0];
    if (!order) {
      logger.warn({ reference }, "Webhook for unknown order");
      return { ignored: true };
    }
    if (order.payment_status === "paid") {
      return { idempotent: true, order };
    }
    if (Number(verified.amount) !== Number(order.total_kobo)) {
      logger.error({ reference, expected: order.total_kobo, got: verified.amount }, "Amount mismatch");
      throw new Error("Payment amount mismatch");
    }
    if ((verified.currency || "NGN").toUpperCase() !== "NGN") {
      throw new Error("Unsupported payment currency");
    }

    const nextStatus = order.status === "pending_payment" ? "paid" : order.status;
    await client.query(
      `UPDATE orders SET payment_status = 'paid', status = $1, updated_at = now() WHERE id = $2`,
      [nextStatus, order.id]
    );
    await client.query(
      `INSERT INTO payments (order_id, provider, reference, amount_kobo, currency, status, raw_event, paid_at)
       VALUES ($1,'paystack',$2,$3,$4,$5,$6, now())
       ON CONFLICT (reference) DO NOTHING`,
      [
        order.id,
        reference,
        Number(verified.amount),
        verified.currency || "NGN",
        "success",
        JSON.stringify({ event: event.event, status: verified.status, channel: verified.channel }),
      ]
    );
    await client.query(
      `INSERT INTO order_status_history (order_id, status, note)
       VALUES ($1, $2, 'Payment received via Paystack')`,
      [order.id, nextStatus]
    );

    return { order: { ...order, status: nextStatus, payment_status: "paid" } };
  });

  if (result.order) {
    sendPaymentReceived({ to: result.order.customer_email, order: result.order }).catch((err) =>
      logger.error({ err }, "Payment email failed")
    );
  }
  return result;
}
