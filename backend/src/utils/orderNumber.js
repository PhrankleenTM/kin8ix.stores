import { randomInt } from "node:crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous 0/O/1/I

function randomCode(length) {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[randomInt(0, ALPHABET.length)];
  }
  return out;
}

function yymmdd(date = new Date()) {
  const yy = String(date.getUTCFullYear()).slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${yy}${mm}${dd}`;
}

/**
 * Generate an order number, e.g. KNG-251205-7K3QP.
 * Collision is handled by the DB unique constraint plus retry in the service.
 */
export function generateOrderNumber(date = new Date()) {
  return `KNG-${yymmdd(date)}-${randomCode(5)}`;
}

export { randomCode };
