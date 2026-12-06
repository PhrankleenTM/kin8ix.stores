import { resend, EMAIL_FROM } from "../config/resend.js";
import { logger } from "../utils/logger.js";
import { escapeHtml } from "../utils/sanitize.js";
import { formatNaira } from "../utils/money.js";
import { getPublicSettings } from "./settings.js";

/** Build a simple branded HTML email shell. */
function renderEmail({ storeName, preheader, heading, bodyHtml }) {
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#F4F6F8;font-family:Arial,Helvetica,sans-serif;color:#0B1220;">
  <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader || "")}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F4F6F8;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E5E9EF;">
        <tr><td style="background:#0B1220;padding:20px 28px;color:#FFFFFF;font-size:20px;font-weight:700;">${escapeHtml(storeName)}</td></tr>
        <tr><td style="padding:28px;">
          <h1 style="margin:0 0 16px;font-size:22px;color:#0B1220;">${escapeHtml(heading)}</h1>
          <div style="font-size:15px;line-height:1.6;color:#334155;">${bodyHtml}</div>
        </td></tr>
        <tr><td style="padding:16px 28px;background:#F4F6F8;color:#64748B;font-size:12px;">
          This is an automated message from ${escapeHtml(storeName)}. Please do not reply.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

async function branding() {
  const settings = await getPublicSettings();
  return {
    storeName: settings.general?.storeName || "Kin8ix E-Commerce",
    supportEmail: settings.contact?.supportEmail || "",
    siteName: settings.general?.storeName || "Kin8ix E-Commerce",
  };
}

/**
 * Low-level send. Failures are logged and swallowed: email must never block an
 * order or payment.
 */
async function send({ to, subject, html, replyTo }) {
  if (!to) return { ok: false, skipped: true };
  try {
    const { error } = await resend.emails.send({
      from: EMAIL_FROM,
      to: Array.isArray(to) ? to : [to],
      subject,
      html,
      reply_to: replyTo,
    });
    if (error) {
      logger.error({ error }, "Resend reported an error");
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    logger.error({ err }, "Failed to send email");
    return { ok: false };
  }
}

export async function sendVerificationEmail({ to, name, url }) {
  const b = await branding();
  const html = renderEmail({
    storeName: b.storeName,
    preheader: "Verify your email to finish setting up your account.",
    heading: "Verify your email",
    bodyHtml: `<p>Hi ${escapeHtml(name || "there")},</p>
      <p>Thanks for joining ${escapeHtml(b.storeName)}. Please confirm your email address to activate your account.</p>
      <p style="margin:24px 0;"><a href="${escapeHtml(url)}" style="background:#D4A017;color:#0B1220;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;display:inline-block;">Verify my email</a></p>
      <p style="font-size:13px;color:#64748B;">If the button does not work, copy and paste this link:<br>${escapeHtml(url)}</p>`,
  });
  return send({ to, subject: `Verify your ${b.storeName} account`, html });
}

export async function sendPasswordResetEmail({ to, name, url }) {
  const b = await branding();
  const html = renderEmail({
    storeName: b.storeName,
    preheader: "Reset your password. This link expires in 1 hour.",
    heading: "Reset your password",
    bodyHtml: `<p>Hi ${escapeHtml(name || "there")},</p>
      <p>We received a request to reset your password. This link expires in 1 hour. If you did not request it, you can ignore this email.</p>
      <p style="margin:24px 0;"><a href="${escapeHtml(url)}" style="background:#D4A017;color:#0B1220;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;display:inline-block;">Choose a new password</a></p>`,
  });
  return send({ to, subject: `Reset your ${b.storeName} password`, html });
}

function itemsTable(items) {
  const rows = items
    .map(
      (i) => `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #E5E9EF;">${escapeHtml(i.product_name)}${
        i.variant_name ? ` <span style="color:#64748B;">— ${escapeHtml(i.variant_name)}</span>` : ""
      }</td>
        <td style="padding:8px 0;border-bottom:1px solid #E5E9EF;text-align:center;">${i.quantity}</td>
        <td style="padding:8px 0;border-bottom:1px solid #E5E9EF;text-align:right;">${escapeHtml(
          formatNaira(i.line_total_kobo)
        )}</td>
      </tr>`
    )
    .join("");
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;">
    <tr><th align="left" style="padding-bottom:8px;color:#64748B;">Item</th>
    <th style="padding-bottom:8px;color:#64748B;">Qty</th>
    <th align="right" style="padding-bottom:8px;color:#64748B;">Total</th></tr>
    ${rows}
  </table>`;
}

export async function sendOrderPlaced({ to, order, items, adminEmails }) {
  const b = await branding();
  const summary = `<p>Thank you for your order <strong>${escapeHtml(order.order_number)}</strong>.</p>
    ${itemsTable(items)}
    <p style="margin-top:16px;">Subtotal: ${escapeHtml(formatNaira(order.subtotal_kobo))}<br>
    Discount: ${escapeHtml(formatNaira(order.discount_kobo))}<br>
    Delivery: ${escapeHtml(formatNaira(order.delivery_fee_kobo))}<br>
    <strong>Total: ${escapeHtml(formatNaira(order.total_kobo))}</strong></p>
    <p>Payment method: ${escapeHtml(order.payment_method === "cod" ? "Pay on Delivery" : "Paystack")}</p>`;
  const html = renderEmail({
    storeName: b.storeName,
    preheader: `Order ${order.order_number} received`,
    heading: "We received your order",
    bodyHtml: summary,
  });
  await send({ to, subject: `Order ${order.order_number} confirmed — ${b.storeName}`, html });

  if (adminEmails) {
    const adminHtml = renderEmail({
      storeName: b.storeName,
      preheader: `New order ${order.order_number}`,
      heading: "New order received",
      bodyHtml: `<p>Order <strong>${escapeHtml(order.order_number)}</strong> from ${escapeHtml(
        order.customer_email || ""
      )}.</p>${itemsTable(items)}<p><strong>Total: ${escapeHtml(formatNaira(order.total_kobo))}</strong></p>`,
    });
    await send({
      to: Array.isArray(adminEmails) ? adminEmails : [adminEmails],
      subject: `New order ${order.order_number}`,
      html: adminHtml,
    });
  }
}

export async function sendPaymentReceived({ to, order }) {
  const b = await branding();
  const html = renderEmail({
    storeName: b.storeName,
    preheader: `Payment received for ${order.order_number}`,
    heading: "Payment received",
    bodyHtml: `<p>We have received payment for order <strong>${escapeHtml(order.order_number)}</strong>.</p>
      <p><strong>Amount: ${escapeHtml(formatNaira(order.total_kobo))}</strong></p>
      <p>We will begin processing your order shortly.</p>`,
  });
  return send({ to, subject: `Payment received — ${escapeHtml(order.order_number)}`, html });
}

const STATUS_COPY = {
  processing: "Your order is now being processed.",
  shipped: "Great news — your order has been shipped.",
  out_for_delivery: "Your order is out for delivery.",
  delivered: "Your order has been delivered. Enjoy!",
  cancelled: "Your order has been cancelled.",
  refunded: "Your order has been refunded.",
};

export async function sendOrderStatusUpdate({ to, order, status }) {
  const b = await branding();
  const copy = STATUS_COPY[status] || `Your order status changed to ${status}.`;
  const html = renderEmail({
    storeName: b.storeName,
    preheader: `Order ${order.order_number}: ${status}`,
    heading: "Order update",
    bodyHtml: `<p>${escapeHtml(copy)}</p>
      <p>Order: <strong>${escapeHtml(order.order_number)}</strong></p>`,
  });
  return send({ to, subject: `Order ${escapeHtml(order.order_number)} update — ${escapeHtml(status)}`, html });
}

export async function sendContactMessage({ to, message }) {
  const b = await branding();
  const html = renderEmail({
    storeName: b.storeName,
    preheader: "New contact message",
    heading: "New contact message",
    bodyHtml: `<p><strong>From:</strong> ${escapeHtml(message.name)} &lt;${escapeHtml(message.email)}&gt;</p>
      ${message.phone ? `<p><strong>Phone:</strong> ${escapeHtml(message.phone)}</p>` : ""}
      <p><strong>Subject:</strong> ${escapeHtml(message.subject || "—")}</p>
      <p style="white-space:pre-wrap;">${escapeHtml(message.message)}</p>`,
  });
  return send({ to, subject: `Contact: ${message.subject || message.name}`, html });
}
