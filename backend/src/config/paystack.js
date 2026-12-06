import { env } from "./env.js";

const PAYSTACK_BASE = "https://api.paystack.co";

/**
 * Thin Paystack REST client (server-side only). Never logs the secret key.
 */
async function paystackFetch(path, { method = "GET", body } = {}) {
  const res = await fetch(`${PAYSTACK_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.status === false) {
    const message = json?.message || `Paystack request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.paystack = json;
    throw err;
  }
  return json.data;
}

/**
 * Initialize a transaction. Amount is in kobo (integer).
 */
export async function initializeTransaction({ email, amountKobo, reference, callbackUrl, metadata }) {
  return paystackFetch("/transaction/initialize", {
    method: "POST",
    body: {
      email,
      amount: amountKobo,
      reference,
      currency: "NGN",
      callback_url: callbackUrl,
      metadata,
    },
  });
}

export async function verifyTransaction(reference) {
  return paystackFetch(`/transaction/verify/${encodeURIComponent(reference)}`);
}

export { paystackFetch };
