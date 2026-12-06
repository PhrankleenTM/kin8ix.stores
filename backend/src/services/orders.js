import { pool, withTransaction } from "../config/db.js";
import { ApiError } from "../utils/errors.js";
import { generateOrderNumber } from "../utils/orderNumber.js";
import { sanitizePlainText } from "../utils/sanitize.js";
import { validateCoupon } from "./coupons.js";
import { getPublicSettings } from "./settings.js";
import { logger } from "../utils/logger.js";
import { sendOrderPlaced, sendOrderStatusUpdate } from "./emails.js";

const TERMINAL = new Set(["cancelled", "refunded", "failed"]);

/** Allowed status transitions (server-side source of truth). */
export const TRANSITIONS = {
  pending_payment: ["paid", "cancelled", "failed"],
  paid: ["processing", "cancelled", "refunded"],
  processing: ["shipped", "cancelled", "refunded"],
  shipped: ["out_for_delivery", "delivered", "refunded"],
  out_for_delivery: ["delivered", "refunded"],
  delivered: ["refunded"],
  cancelled: [],
  refunded: [],
  failed: [],
};

function normalizeItems(items) {
  // Merge duplicate (product, variant) pairs and sort deterministically.
  const map = new Map();
  for (const item of items) {
    const key = `${item.product_id}::${item.variant_id || ""}`;
    const existing = map.get(key);
    if (existing) existing.quantity += item.quantity;
    else map.set(key, { ...item });
  }
  return [...map.values()].sort((a, b) =>
    `${a.product_id}${a.variant_id || ""}`.localeCompare(`${b.product_id}${b.variant_id || ""}`)
  );
}

/**
 * Create an order inside one transaction. The client can never supply prices,
 * fees, totals or discounts; everything is recomputed from the database.
 *
 * @param {object} opts
 * @param {{ id: string, email: string }} opts.user
 * @param {object} opts.input validated body
 */
export async function createOrder({ user, input }) {
  const settings = await getPublicSettings();
  const commerce = settings.commerce || {};

  if (settings.general?.maintenanceMode) {
    throw ApiError.conflict("The store is temporarily unable to accept orders");
  }

  const items = normalizeItems(input.items);
  const paymentMethod = input.payment_method;
  const deliveryMethod = input.delivery_method;

  const orderResult = await withTransaction(async (client) => {
    // --- Resolve shipping details -----------------------------------------
    let shipping;
    let state = null;

    if (deliveryMethod === "pickup") {
      if (!commerce.enablePickup) throw ApiError.badRequest("Store pickup is not available");
      shipping = {
        full_name: input.shipping_full_name || user.name || "Customer",
        phone: input.shipping_phone || "",
        state: "Lagos",
        city: "Lagos",
        street: commerce.pickupAddress || "Store pickup",
        landmark: "",
      };
      state = "Lagos";
    } else {
      const { rows: addrRows } = await client.query(
        `SELECT * FROM addresses WHERE id = $1 AND user_id = $2`,
        [input.address_id, user.id]
      );
      const address = addrRows[0];
      if (!address) throw ApiError.badRequest("Please choose a valid delivery address");
      shipping = {
        full_name: address.full_name,
        phone: address.phone,
        state: address.state,
        city: address.city,
        street: address.street,
        landmark: address.landmark || "",
      };
      state = address.state;
    }

    // --- Lock products and variants (sorted, consistent order) ------------
    const productIds = [...new Set(items.map((i) => i.product_id))].sort();
    const variantIds = [...new Set(items.map((i) => i.variant_id).filter(Boolean))].sort();

    const { rows: products } = await client.query(
      `SELECT id, name, sku, price_kobo, stock_quantity, status, category_id
         FROM products WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [productIds]
    );
    const productMap = new Map(products.map((p) => [p.id, p]));

    let variantRows = [];
    if (variantIds.length) {
      const res = await client.query(
        `SELECT id, product_id, name, sku, price_kobo, stock_quantity, image_url, is_active
           FROM product_variants WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
        [variantIds]
      );
      variantRows = res.rows;
    }
    const variantMap = new Map(variantRows.map((v) => [v.id, v]));

    // --- Validate each line and compute subtotal --------------------------
    const failures = [];
    const lines = [];
    let subtotal = 0;

    for (const item of items) {
      const product = productMap.get(item.product_id);
      if (!product || product.status !== "published") {
        failures.push({ product_id: item.product_id, reason: "Product is unavailable" });
        continue;
      }
      let variant = null;
      let unitPrice = Number(product.price_kobo);
      let available = Number(product.stock_quantity);
      let sku = product.sku;
      let variantName = null;

      if (item.variant_id) {
        variant = variantMap.get(item.variant_id);
        if (!variant || variant.product_id !== product.id || !variant.is_active) {
          failures.push({ product_id: item.product_id, reason: "Selected option is unavailable" });
          continue;
        }
        if (variant.price_kobo != null) unitPrice = Number(variant.price_kobo);
        available = Number(variant.stock_quantity);
        sku = variant.sku;
        variantName = variant.name;
      }

      if (available < item.quantity) {
        failures.push({
          product_id: item.product_id,
          reason: available <= 0 ? "Out of stock" : `Only ${available} left in stock`,
        });
        continue;
      }

      const lineTotal = unitPrice * item.quantity;
      subtotal += lineTotal;
      lines.push({
        product,
        variant,
        unitPrice,
        quantity: item.quantity,
        lineTotal,
        sku,
        variantName,
        image_url: variant?.image_url || null,
      });
    }

    if (failures.length) {
      throw new ApiError(
        409,
        "stock_unavailable",
        "Some items in your cart are unavailable",
        failures
      );
    }
    if (!lines.length) throw ApiError.badRequest("Your cart is empty");
    if (subtotal <= 0) throw ApiError.badRequest("Invalid order total");

    // --- Coupon ------------------------------------------------------------
    let discount = 0;
    let coupon = null;
    if (input.coupon_code) {
      if (commerce.enableCoupons === false) throw ApiError.badRequest("Coupons are disabled");
      const result = await validateCoupon({
        db: client,
        code: input.coupon_code,
        subtotalKobo: subtotal,
        userId: user.id,
      });
      coupon = result.coupon;
      discount = result.discountKobo;
    }

    // --- Delivery fee ------------------------------------------------------
    let deliveryFee = 0;
    let zone = null;
    if (deliveryMethod === "delivery") {
      const { rows: z } = await client.query(
        `SELECT * FROM delivery_zones WHERE state = $1`,
        [state]
      );
      zone = z[0];
      if (!zone || !zone.is_active) {
        throw ApiError.badRequest("We do not currently deliver to this state");
      }
      deliveryFee = Number(zone.fee_kobo);
    }

    // --- Payment method validation ----------------------------------------
    if (paymentMethod === "paystack") {
      if (settings.payments?.enablePaystack === false) {
        throw ApiError.badRequest("Card payment is currently unavailable");
      }
    } else if (paymentMethod === "cod") {
      if (settings.payments?.enableCod === false) {
        throw ApiError.badRequest("Pay on Delivery is not available");
      }
      if (deliveryMethod === "delivery") {
        if (zone && zone.cod_allowed === false) {
          throw ApiError.badRequest("Pay on Delivery is not available for this state");
        }
        const restricted = settings.payments?.codRestrictedStates || [];
        if (restricted.includes(state)) {
          throw ApiError.badRequest("Pay on Delivery is not available for this state");
        }
      }
    } else {
      throw ApiError.badRequest("Invalid payment method");
    }

    const total = subtotal - discount + deliveryFee;
    if (total < 0) throw ApiError.badRequest("Invalid order total");

    // --- Generate a unique order number -----------------------------------
    let orderNumber = "";
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = generateOrderNumber();
      const { rowCount } = await client.query(
        `SELECT 1 FROM orders WHERE order_number = $1`,
        [candidate]
      );
      if (rowCount === 0) {
        orderNumber = candidate;
        break;
      }
    }
    if (!orderNumber) throw ApiError.internal("Could not generate an order number");

    const autoCancel = Number(commerce.orderAutoCancelMinutes || 60);
    const expiresAt =
      paymentMethod === "paystack" ? new Date(Date.now() + autoCancel * 60 * 1000) : null;
    const status = paymentMethod === "cod" ? "processing" : "pending_payment";
    const paymentStatus = "unpaid";

    // --- Insert order ------------------------------------------------------
    const { rows: orderRows } = await client.query(
      `INSERT INTO orders (
         order_number, user_id, status, payment_status, payment_method, delivery_method,
         subtotal_kobo, discount_kobo, delivery_fee_kobo, total_kobo, coupon_code,
         shipping_full_name, shipping_phone, shipping_state, shipping_city,
         shipping_street, shipping_landmark, customer_email, expires_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       RETURNING *`,
      [
        orderNumber,
        user.id,
        status,
        paymentStatus,
        paymentMethod,
        deliveryMethod,
        subtotal,
        discount,
        deliveryFee,
        total,
        coupon ? coupon.code : null,
        shipping.full_name,
        shipping.phone,
        shipping.state,
        shipping.city,
        shipping.street,
        shipping.landmark,
        user.email,
        expiresAt,
      ]
    );
    const order = orderRows[0];

    // --- Order items + stock decrement + stock_adjustments ----------------
    for (const line of lines) {
      await client.query(
        `INSERT INTO order_items (
           order_id, product_id, variant_id, product_name, variant_name, sku,
           unit_price_kobo, quantity, line_total_kobo, image_url
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          order.id,
          line.product.id,
          line.variant ? line.variant.id : null,
          line.product.name,
          line.variantName,
          line.sku,
          line.unitPrice,
          line.quantity,
          line.lineTotal,
          line.image_url,
        ]
      );

      if (line.variant) {
        await client.query(
          `UPDATE product_variants SET stock_quantity = stock_quantity - $1, updated_at = now()
            WHERE id = $2`,
          [line.quantity, line.variant.id]
        );
        await client.query(
          `INSERT INTO stock_adjustments (product_id, variant_id, change, reason, order_id, created_by)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [line.product.id, line.variant.id, -line.quantity, "Order placed", order.id, user.id]
        );
      } else {
        await client.query(
          `UPDATE products SET stock_quantity = stock_quantity - $1, updated_at = now()
            WHERE id = $2`,
          [line.quantity, line.product.id]
        );
        await client.query(
          `INSERT INTO stock_adjustments (product_id, variant_id, change, reason, order_id, created_by)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [line.product.id, null, -line.quantity, "Order placed", order.id, user.id]
        );
      }
    }

    // --- Status history ----------------------------------------------------
    await client.query(
      `INSERT INTO order_status_history (order_id, status, note, changed_by)
       VALUES ($1, $2, $3, $4)`,
      [order.id, status, paymentMethod === "cod" ? "Order placed (pay on delivery)" : "Order placed", user.id]
    );

    // --- Coupon usage ------------------------------------------------------
    if (coupon) {
      await client.query(
        `UPDATE coupons SET used_count = used_count + 1 WHERE id = $1`,
        [coupon.id]
      );
      await client.query(
        `INSERT INTO coupon_redemptions (coupon_id, user_id, order_id) VALUES ($1,$2,$3)`,
        [coupon.id, user.id, order.id]
      );
    }

    // --- Order items for email --------------------------------------------
    const { rows: emailItems } = await client.query(
      `SELECT product_name, variant_name, quantity, line_total_kobo FROM order_items WHERE order_id = $1`,
      [order.id]
    );

    return { order, items: emailItems };
  });

  // Email after commit; never block the order.
  const settingsAfter = settings;
  const adminEmails = (settingsAfter.contact?.adminEmails || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  sendOrderPlaced({
    to: orderResult.order.customer_email,
    order: orderResult.order,
    items: orderResult.items,
    adminEmails,
  }).catch((err) => logger.error({ err }, "Order email failed"));

  return orderResult.order;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listUserOrders(userId, { page = 1, limit = 10 } = {}) {
  const offset = (page - 1) * limit;
  const { rows } = await pool.query(
    `SELECT o.*, COUNT(*) OVER() AS total_count
       FROM orders o
      WHERE o.user_id = $1
      ORDER BY o.created_at DESC
      LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );
  const total = rows[0]?.total_count ? Number(rows[0].total_count) : 0;
  const orders = rows.map((r) => {
    const { total_count, ...rest } = r;
    return rest;
  });
  return { orders, total };
}

export async function getOrderSummaryItems(orderIds) {
  if (!orderIds.length) return [];
  const { rows } = await pool.query(
    `SELECT order_id, product_name, variant_name, quantity, line_total_kobo
       FROM order_items WHERE order_id = ANY($1::uuid[])`,
    [orderIds]
  );
  return rows;
}

export async function getUserOrder({ orderNumber, userId }) {
  const { rows } = await pool.query(
    `SELECT * FROM orders WHERE order_number = $1 AND user_id = $2`,
    [orderNumber, userId]
  );
  const order = rows[0];
  if (!order) throw ApiError.notFound("Order not found");
  const { rows: items } = await pool.query(
    `SELECT * FROM order_items WHERE order_id = $1 ORDER BY id`,
    [order.id]
  );
  const { rows: history } = await pool.query(
    `SELECT status, note, created_at FROM order_status_history
      WHERE order_id = $1 ORDER BY created_at ASC`,
    [order.id]
  );
  const { rows: payments } = await pool.query(
    `SELECT reference, amount_kobo, status, paid_at FROM payments WHERE order_id = $1`,
    [order.id]
  );
  return { ...order, items, history, payments };
}

// ---------------------------------------------------------------------------
// Stock restoration + cancellation
// ---------------------------------------------------------------------------

async function restoreStock(client, orderId, actorId, reason) {
  const { rows: items } = await client.query(
    `SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = $1`,
    [orderId]
  );
  for (const item of items) {
    if (item.variant_id) {
      await client.query(
        `UPDATE product_variants SET stock_quantity = stock_quantity + $1, updated_at = now()
          WHERE id = $2`,
        [item.quantity, item.variant_id]
      );
    } else {
      await client.query(
        `UPDATE products SET stock_quantity = stock_quantity + $1, updated_at = now()
          WHERE id = $2`,
        [item.quantity, item.product_id]
      );
    }
    await client.query(
      `INSERT INTO stock_adjustments (product_id, variant_id, change, reason, order_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [item.product_id, item.variant_id, item.quantity, reason, orderId, actorId || null]
    );
  }

  // Release coupon usage tied to this order.
  const { rows: redemptions } = await client.query(
    `SELECT coupon_id FROM coupon_redemptions WHERE order_id = $1`,
    [orderId]
  );
  for (const r of redemptions) {
    await client.query(
      `UPDATE coupons SET used_count = GREATEST(used_count - 1, 0) WHERE id = $1`,
      [r.coupon_id]
    );
  }
  await client.query(`DELETE FROM coupon_redemptions WHERE order_id = $1`, [orderId]);
}

async function setStatus(client, { orderId, status, note, actorId }) {
  await client.query(
    `UPDATE orders SET status = $1, updated_at = now() WHERE id = $2`,
    [status, orderId]
  );
  await client.query(
    `INSERT INTO order_status_history (order_id, status, note, changed_by)
     VALUES ($1, $2, $3, $4)`,
    [orderId, status, note || null, actorId || null]
  );
}

/** Customer cancellation rules from the PRD. */
export async function cancelOrderByUser({ orderNumber, userId }) {
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT * FROM orders WHERE order_number = $1 AND user_id = $2 FOR UPDATE`,
      [orderNumber, userId]
    );
    const order = rows[0];
    if (!order) throw ApiError.notFound("Order not found");
    if (TERMINAL.has(order.status)) {
      throw ApiError.badRequest("This order can no longer be cancelled");
    }
    const cancellable =
      order.status === "pending_payment" ||
      (order.status === "paid");
    if (!cancellable) throw ApiError.badRequest("This order can no longer be cancelled");

    await restoreStock(client, order.id, userId, "Order cancelled by customer");
    await client.query(
      `UPDATE orders SET status = 'cancelled', updated_at = now() WHERE id = $1`,
      [order.id]
    );
    await client.query(
      `INSERT INTO order_status_history (order_id, status, note, changed_by)
       VALUES ($1, 'cancelled', $2, $3)`,
      [order.id, order.payment_status === "paid" ? "Cancelled — refund required" : "Cancelled by customer", userId]
    );
    return order;
  });
  return result;
}

/** Opportunistic + cron expiry of stale pending_payment orders. */
export async function expirePendingOrders() {
  const { rows: expired } = await pool.query(
    `SELECT id FROM orders WHERE status = 'pending_payment' AND expires_at IS NOT NULL AND expires_at < now() LIMIT 50`
  );
  let count = 0;
  for (const { id } of expired) {
    try {
      await withTransaction(async (client) => {
        const { rows } = await client.query(
          `SELECT * FROM orders WHERE id = $1 FOR UPDATE`,
          [id]
        );
        const order = rows[0];
        if (!order || order.status !== "pending_payment") return;
        await restoreStock(client, order.id, null, "Order expired");
        await client.query(
          `UPDATE orders SET status = 'failed', payment_status = CASE WHEN payment_status='paid' THEN payment_status ELSE 'failed' END, updated_at = now() WHERE id = $1`,
          [order.id]
        );
        await client.query(
          `INSERT INTO order_status_history (order_id, status, note)
           VALUES ($1, 'failed', 'Order expired (payment not completed)')`,
          [order.id]
        );
      });
      count += 1;
    } catch (err) {
      logger.error({ err, orderId: id }, "Failed to expire order");
    }
  }
  return count;
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export async function listAdminOrders(filters) {
  const {
    status,
    payment_status,
    from,
    to,
    q,
    page = 1,
    limit = 20,
  } = filters;
  const where = [];
  const params = [];
  if (status) {
    params.push(status);
    where.push(`o.status = $${params.length}`);
  }
  if (payment_status) {
    params.push(payment_status);
    where.push(`o.payment_status = $${params.length}`);
  }
  if (from) {
    params.push(from);
    where.push(`o.created_at >= $${params.length}`);
  }
  if (to) {
    params.push(to);
    where.push(`o.created_at < ($${params.length}::date + interval '1 day')`);
  }
  if (q) {
    params.push(`%${q}%`);
    where.push(
      `(o.order_number ILIKE $${params.length} OR o.customer_email ILIKE $${params.length}
        OR o.shipping_full_name ILIKE $${params.length} OR o.shipping_phone ILIKE $${params.length})`
    );
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const offset = (page - 1) * limit;

  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS count FROM orders o ${whereSql}`,
    params
  );
  const total = countRes.rows[0].count;

  params.push(limit);
  const limitIdx = params.length;
  params.push(offset);
  const offsetIdx = params.length;

  const { rows } = await pool.query(
    `SELECT o.* FROM orders o ${whereSql}
      ORDER BY o.created_at DESC LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params
  );
  return { orders: rows, total, page, limit };
}

export async function getAdminOrder(id) {
  const { rows } = await pool.query(`SELECT * FROM orders WHERE id = $1`, [id]);
  const order = rows[0];
  if (!order) throw ApiError.notFound("Order not found");
  const { rows: items } = await pool.query(
    `SELECT * FROM order_items WHERE order_id = $1 ORDER BY id`,
    [order.id]
  );
  const { rows: history } = await pool.query(
    `SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC`,
    [order.id]
  );
  const { rows: payments } = await pool.query(
    `SELECT * FROM payments WHERE order_id = $1 ORDER BY created_at DESC`,
    [order.id]
  );
  let customer = null;
  if (order.user_id) {
    const c = await pool.query(
      `SELECT p.full_name, p.phone, u.email FROM profiles p
         JOIN "user" u ON u.id = p.user_id WHERE p.user_id = $1`,
      [order.user_id]
    );
    customer = c.rows[0] || null;
  }
  return { ...order, items, history, payments, customer };
}

/**
 * Admin status change with server-side transition validation.
 * Restores stock on cancellation. Emails the customer when requested.
 */
export async function updateOrderStatus({ orderId, status, note, actorId, notify = true }) {
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT * FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId]
    );
    const order = rows[0];
    if (!order) throw ApiError.notFound("Order not found");
    if (order.status === status) return { order, changed: false };

    const allowed = TRANSITIONS[order.status] || [];
    if (!allowed.includes(status)) {
      throw ApiError.badRequest(`Cannot change status from ${order.status} to ${status}`);
    }

    if (status === "cancelled") {
      await restoreStock(client, order.id, actorId, "Order cancelled by admin");
    }

    const paymentPatch =
      status === "refunded"
        ? `, payment_status = 'refunded'`
        : "";
    await client.query(
      `UPDATE orders SET status = $1${paymentPatch}, updated_at = now() WHERE id = $2`,
      [status, order.id]
    );
    await client.query(
      `INSERT INTO order_status_history (order_id, status, note, changed_by)
       VALUES ($1, $2, $3, $4)`,
      [order.id, status, note || null, actorId]
    );
    return { order: { ...order, status }, changed: true };
  });

  if (result.changed && notify) {
    sendOrderStatusUpdate({
      to: result.order.customer_email,
      order: result.order,
      status,
    }).catch((err) => logger.error({ err }, "Status email failed"));
  }
  return result;
}

/** Mark a Pay on Delivery order as paid (admin action). */
export async function markOrderPaid({ orderId, actorId }) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT * FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId]
    );
    const order = rows[0];
    if (!order) throw ApiError.notFound("Order not found");
    if (order.payment_status === "paid") return order;
    await client.query(
      `UPDATE orders SET payment_status = 'paid', updated_at = now() WHERE id = $1`,
      [order.id]
    );
    await client.query(
      `INSERT INTO order_status_history (order_id, status, note, changed_by)
       VALUES ($1, $2, $3, $4)`,
      [order.id, order.status, "Marked as paid (cash collected)", actorId]
    );
    return { ...order, payment_status: "paid" };
  });
}

export async function setInternalNote(orderId, note) {
  const { rows } = await pool.query(
    `UPDATE orders SET internal_notes = $1, updated_at = now() WHERE id = $2 RETURNING *`,
    [sanitizePlainText(note), orderId]
  );
  if (!rows[0]) throw ApiError.notFound("Order not found");
  return rows[0];
}
