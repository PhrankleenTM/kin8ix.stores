import express, { Router } from "express";
import { pool, withTransaction } from "../config/db.js";
import { ApiError, asyncHandler } from "../utils/errors.js";
import { requireAuth, requireVerifiedEmail } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  addressCreate,
  addressUpdate,
  cartPut,
  wishlistItem,
  couponValidate,
  orderCreate,
  orderNumberParam,
  profileUpdate,
  accountDeletion,
  uploadSign,
  idParam,
} from "../validators/schemas.js";
import { getPublicSettings } from "../services/settings.js";
import { resolveCartLines, getUserCart, assertNoFailures } from "../services/cart.js";
import { validateCoupon } from "../services/coupons.js";
import {
  createOrder,
  listUserOrders,
  getUserOrder,
  cancelOrderByUser,
  getOrderSummaryItems,
} from "../services/orders.js";
import { initPaystack } from "../services/payments.js";
import {
  MAX_UPLOAD_BYTES,
  saveUpload,
  signUpload,
} from "../services/storage.js";
import { writeActivity } from "../services/activity.js";

const router = Router();

router.get(
  "/account/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  })
);

router.patch(
  "/account/profile",
  requireAuth,
  validate({ body: profileUpdate }),
  asyncHandler(async (req, res) => {
    const { fullName, phone, avatarUrl } = req.body;
    const sets = [];
    const params = [];
    if (fullName !== undefined) {
      params.push(fullName);
      sets.push(`full_name = $${params.length}`);
    }
    if (phone !== undefined) {
      params.push(phone);
      sets.push(`phone = $${params.length}`);
    }
    if (avatarUrl !== undefined) {
      params.push(avatarUrl);
      sets.push(`avatar_url = $${params.length}`);
    }
    if (!sets.length) return res.json({ user: req.user });
    params.push(req.user.id);
    const { rows } = await pool.query(
      `UPDATE profiles SET ${sets.join(", ")}, updated_at = now()
        WHERE user_id = $${params.length} RETURNING full_name, phone, avatar_url`,
      params
    );
    res.json({
      user: {
        ...req.user,
        name: rows[0].full_name,
        phone: rows[0].phone,
        avatarUrl: rows[0].avatar_url,
      },
    });
  })
);

router.post(
  "/account/deletion-request",
  requireAuth,
  validate({ body: accountDeletion }),
  asyncHandler(async (req, res) => {
    await pool.query(
      `INSERT INTO account_deletion_requests (user_id, note) VALUES ($1, $2)`,
      [req.user.id, req.body.note || null]
    );
    res.status(201).json({ ok: true, message: "Your deletion request has been recorded." });
  })
);

// --- Addresses -------------------------------------------------------------
router.get(
  "/addresses",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC`,
      [req.user.id]
    );
    res.json({
      addresses: rows.map((a) => ({
        id: a.id,
        fullName: a.full_name,
        phone: a.phone,
        state: a.state,
        city: a.city,
        street: a.street,
        landmark: a.landmark || "",
        isDefault: a.is_default,
      })),
    });
  })
);

router.post(
  "/addresses",
  requireAuth,
  validate({ body: addressCreate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const { rows: count } = await pool.query(
      `SELECT COUNT(*)::int AS n FROM addresses WHERE user_id = $1`,
      [req.user.id]
    );
    const makeDefault = b.isDefault || count[0].n === 0;
    const address = await withTransaction(async (client) => {
      if (makeDefault) {
        await client.query(`UPDATE addresses SET is_default = false WHERE user_id = $1`, [req.user.id]);
      }
      const { rows } = await client.query(
        `INSERT INTO addresses (user_id, full_name, phone, state, city, street, landmark, is_default)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [req.user.id, b.fullName, b.phone, b.state, b.city, b.street, b.landmark, makeDefault]
      );
      return rows[0];
    });
    res.status(201).json({
      address: {
        id: address.id,
        fullName: address.full_name,
        phone: address.phone,
        state: address.state,
        city: address.city,
        street: address.street,
        landmark: address.landmark || "",
        isDefault: address.is_default,
      },
    });
  })
);

router.patch(
  "/addresses/:id",
  requireAuth,
  validate({ params: idParam, body: addressUpdate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const address = await withTransaction(async (client) => {
      const { rows: own } = await client.query(
        `SELECT id FROM addresses WHERE id = $1 AND user_id = $2`,
        [req.params.id, req.user.id]
      );
      if (!own[0]) throw ApiError.notFound("Address not found");
      if (b.isDefault) {
        await client.query(`UPDATE addresses SET is_default = false WHERE user_id = $1`, [req.user.id]);
      }
      const map = {
        fullName: "full_name",
        phone: "phone",
        state: "state",
        city: "city",
        street: "street",
        landmark: "landmark",
        isDefault: "is_default",
      };
      const sets = [];
      const params = [];
      for (const [key, col] of Object.entries(map)) {
        if (b[key] !== undefined) {
          params.push(b[key]);
          sets.push(`${col} = $${params.length}`);
        }
      }
      if (!sets.length) {
        const { rows } = await client.query(`SELECT * FROM addresses WHERE id = $1`, [req.params.id]);
        return rows[0];
      }
      params.push(req.params.id);
      const { rows } = await client.query(
        `UPDATE addresses SET ${sets.join(", ")}, updated_at = now()
          WHERE id = $${params.length} RETURNING *`,
        params
      );
      return rows[0];
    });
    res.json({
      address: {
        id: address.id,
        fullName: address.full_name,
        phone: address.phone,
        state: address.state,
        city: address.city,
        street: address.street,
        landmark: address.landmark || "",
        isDefault: address.is_default,
      },
    });
  })
);

router.delete(
  "/addresses/:id",
  requireAuth,
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING is_default`,
      [req.params.id, req.user.id]
    );
    if (!rows[0]) throw ApiError.notFound("Address not found");
    if (rows[0].is_default) {
      await pool.query(
        `UPDATE addresses SET is_default = true WHERE id = (
           SELECT id FROM addresses WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1)`,
        [req.user.id]
      );
    }
    res.json({ ok: true });
  })
);

// --- Cart ------------------------------------------------------------------
router.get(
  "/cart",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await getUserCart(req.user.id));
  })
);

router.put(
  "/cart",
  requireAuth,
  validate({ body: cartPut }),
  asyncHandler(async (req, res) => {
    const settings = await getPublicSettings();
    const maxQty = Number(settings.commerce?.maxQtyPerOrder || 10);
    const items = req.body.items.map((i) => ({ ...i, quantity: Math.min(i.quantity, maxQty) }));
    if (!items.length) {
      await pool.query(`DELETE FROM cart_items WHERE user_id = $1`, [req.user.id]);
      return res.json({ items: [], subtotalKobo: 0, count: 0 });
    }
    const resolved = await resolveCartLines(items);
    assertNoFailures(resolved.failures);

    await withTransaction(async (client) => {
      await client.query(`DELETE FROM cart_items WHERE user_id = $1`, [req.user.id]);
      for (const item of items) {
        await client.query(
          `INSERT INTO cart_items (user_id, product_id, variant_id, quantity)
           VALUES ($1,$2,$3,$4)`,
          [req.user.id, item.productId, item.variantId || null, item.quantity]
        );
      }
    });
    res.json(await getUserCart(req.user.id));
  })
);

router.delete(
  "/cart",
  requireAuth,
  asyncHandler(async (req, res) => {
    await pool.query(`DELETE FROM cart_items WHERE user_id = $1`, [req.user.id]);
    res.json({ items: [], subtotalKobo: 0, count: 0 });
  })
);

// --- Wishlist --------------------------------------------------------------
router.get(
  "/wishlist",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT p.id, p.name, p.slug, p.price_kobo, p.compare_at_price_kobo, p.stock_quantity,
              pi.url AS image_url
         FROM wishlist_items w
         JOIN products p ON p.id = w.product_id
         LEFT JOIN LATERAL (
           SELECT url FROM product_images WHERE product_id = p.id
            ORDER BY is_primary DESC, sort_order ASC LIMIT 1) pi ON true
        WHERE w.user_id = $1
        ORDER BY w.created_at DESC`,
      [req.user.id]
    );
    res.json({
      items: rows.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        priceKobo: Number(p.price_kobo),
        compareAtPriceKobo: p.compare_at_price_kobo != null ? Number(p.compare_at_price_kobo) : null,
        inStock: Number(p.stock_quantity) > 0,
        imageUrl: p.image_url,
      })),
    });
  })
);

router.post(
  "/wishlist",
  requireAuth,
  validate({ body: wishlistItem }),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT 1 FROM products WHERE id = $1 AND status = 'published'`,
      [req.body.productId]
    );
    if (!rows[0]) throw ApiError.notFound("Product not found");
    await pool.query(
      `INSERT INTO wishlist_items (user_id, product_id) VALUES ($1,$2)
       ON CONFLICT (user_id, product_id) DO NOTHING`,
      [req.user.id, req.body.productId]
    );
    res.status(201).json({ ok: true });
  })
);

router.delete(
  "/wishlist/:id",
  requireAuth,
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    await pool.query(
      `DELETE FROM wishlist_items WHERE user_id = $1 AND product_id = $2`,
      [req.user.id, req.params.id]
    );
    res.json({ ok: true });
  })
);

// --- Coupons ---------------------------------------------------------------
router.post(
  "/coupons/validate",
  requireAuth,
  validate({ body: couponValidate }),
  asyncHandler(async (req, res) => {
    const settings = await getPublicSettings();
    if (settings.commerce?.enableCoupons === false) {
      throw ApiError.badRequest("Coupons are currently disabled");
    }
    const resolved = await resolveCartLines(req.body.items);
    assertNoFailures(resolved.failures);
    const { coupon, discountKobo } = await validateCoupon({
      code: req.body.code,
      subtotalKobo: resolved.subtotalKobo,
      userId: req.user.id,
    });
    res.json({
      valid: true,
      code: coupon.code,
      type: coupon.type,
      discountKobo,
      subtotalKobo: resolved.subtotalKobo,
      totalKobo: resolved.subtotalKobo - discountKobo,
    });
  })
);

// --- Orders ----------------------------------------------------------------
router.post(
  "/orders",
  requireAuth,
  requireVerifiedEmail,
  validate({ body: orderCreate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const order = await createOrder({
      user: req.user,
      input: {
        items: b.items.map((i) => ({
          product_id: i.productId,
          variant_id: i.variantId || null,
          quantity: i.quantity,
        })),
        delivery_method: b.deliveryMethod,
        payment_method: b.paymentMethod,
        address_id: b.addressId || null,
        coupon_code: b.couponCode || null,
        shipping_full_name: b.shippingFullName,
        shipping_phone: b.shippingPhone,
      },
    });
    res.status(201).json({ order });
  })
);

router.get(
  "/orders",
  requireAuth,
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const { orders, total } = await listUserOrders(req.user.id, { page, limit });
    const items = await getOrderSummaryItems(orders.map((o) => o.id));
    const byOrder = new Map();
    for (const it of items) {
      if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, []);
      byOrder.get(it.order_id).push({
        name: it.product_name,
        variantName: it.variant_name,
        quantity: it.quantity,
        lineTotalKobo: Number(it.line_total_kobo),
      });
    }
    res.json({
      orders: orders.map((o) => ({ ...o, items: byOrder.get(o.id) || [] })),
      total,
      page,
      limit,
    });
  })
);

router.get(
  "/orders/:orderNumber",
  requireAuth,
  validate({ params: orderNumberParam }),
  asyncHandler(async (req, res) => {
    const order = await getUserOrder({ orderNumber: req.params.orderNumber.toUpperCase(), userId: req.user.id });
    res.json({ order });
  })
);

router.post(
  "/orders/:orderNumber/pay",
  requireAuth,
  requireVerifiedEmail,
  validate({ params: orderNumberParam }),
  asyncHandler(async (req, res) => {
    const result = await initPaystack({
      userId: req.user.id,
      orderNumber: req.params.orderNumber.toUpperCase(),
    });
    res.json(result);
  })
);

router.post(
  "/orders/:orderNumber/cancel",
  requireAuth,
  requireVerifiedEmail,
  validate({ params: orderNumberParam }),
  asyncHandler(async (req, res) => {
    const order = await cancelOrderByUser({
      orderNumber: req.params.orderNumber.toUpperCase(),
      userId: req.user.id,
    });
    res.json({ ok: true, status: "cancelled", order_number: order.order_number });
  })
);

// --- Uploads ---------------------------------------------------------------
router.post(
  "/uploads/sign",
  requireAuth,
  validate({ body: uploadSign }),
  asyncHandler(async (req, res) => {
    const { folder } = req.body;
    if (folder !== "avatars") {
      if (!req.user.emailVerified) throw ApiError.forbidden("Please verify your email first");
      if (req.user.role !== "admin" && req.user.role !== "super_admin") throw ApiError.forbidden();
    }
    const signed = signUpload(folder);
    await writeActivity({
      actorId: req.user.id,
      action: "upload.sign",
      entity: "upload",
      summary: `Signed upload for ${folder}`,
    });
    res.json(signed);
  })
);

router.post(
  "/uploads/file",
  express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
  requireAuth,
  asyncHandler(async (req, res) => {
    const folder = String(req.get("x-upload-folder") || "");
    if (!folder) throw ApiError.badRequest("Missing upload folder");
    if (folder !== "avatars") {
      if (!req.user.emailVerified) throw ApiError.forbidden("Please verify your email first");
      if (req.user.role !== "admin" && req.user.role !== "super_admin") throw ApiError.forbidden();
    }
    if (!Buffer.isBuffer(req.body)) throw ApiError.badRequest("Expected a raw image body");
    const baseUrl = `${req.protocol}://${req.get("host")}`;
    let saved;
    try {
      saved = await saveUpload({
        folder,
        buffer: req.body,
        mime: req.get("content-type"),
        baseUrl,
      });
    } catch (err) {
      throw ApiError.badRequest(err?.message || "Upload failed");
    }
    await writeActivity({
      actorId: req.user.id,
      action: "upload.file",
      entity: "upload",
      summary: `Uploaded image to ${folder}`,
    });
    res.status(201).json(saved);
  })
);

export default router;
