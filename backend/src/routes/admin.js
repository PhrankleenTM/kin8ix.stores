import { Router } from "express";
import { pool, withTransaction } from "../config/db.js";
import { ApiError, asyncHandler } from "../utils/errors.js";
import { requireAdmin, requireSuperAdmin } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  idParam,
  userIdParam,
  productCreate,
  productUpdate,
  inventoryPatch,
  categoryBody,
  categoryUpdate,
  brandBody,
  brandUpdate,
  couponBody,
  couponUpdate,
  zoneBody,
  zoneUpdate,
  bannerBody,
  bannerUpdate,
  pageBody,
  pageUpdate,
  faqBody,
  faqUpdate,
  homeSectionBody,
  trustBadgeBody,
  trustBadgeUpdate,
  orderStatusBody,
  orderNoteBody,
  adminUserPatch,
  settingsBody,
  deletionRequestPatch,
} from "../validators/schemas.js";
import { listProducts, mapProduct, loadRelations, SELECT_PRODUCT } from "../services/catalog.js";
import {
  listAdminOrders,
  getAdminOrder,
  updateOrderStatus,
  markOrderPaid,
  setInternalNote,
} from "../services/orders.js";
import { getAdminSettings, upsertSettings } from "../services/settings.js";
import { writeActivity } from "../services/activity.js";

const router = Router();
router.use(requireAdmin);

// --- helpers ---------------------------------------------------------------

function slugify(value) {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 200);
}

function paging(q) {
  const page = Math.max(1, Number(q.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(q.limit) || 20));
  return { page, limit, offset: (page - 1) * limit };
}

function num(v) {
  return v == null ? null : Number(v);
}

async function adminProduct(id) {
  const { rows } = await pool.query(`${SELECT_PRODUCT} WHERE p.id = $1`, [id]);
  const row = rows[0];
  if (!row) throw ApiError.notFound("Product not found");
  const rel = await loadRelations([row.id]);
  const product = mapProduct(
    row,
    {
      images: rel.images.get(row.id) || [],
      specs: rel.specs.get(row.id) || [],
      variants: rel.variants.get(row.id) || [],
    },
    { includeCost: true }
  );
  product.weightGrams = row.weight_grams;
  product.images = (rel.images.get(row.id) || []).map((i) => ({
    url: i.url,
    publicId: i.public_id || null,
    altText: i.alt_text || "",
    isPrimary: i.is_primary,
    sortOrder: i.sort_order,
  }));
  return product;
}

const PRODUCT_FIELDS = {
  name: "name",
  slug: "slug",
  sku: "sku",
  brandId: "brand_id",
  categoryId: "category_id",
  shortDescription: "short_description",
  description: "description",
  priceKobo: "price_kobo",
  compareAtPriceKobo: "compare_at_price_kobo",
  costPriceKobo: "cost_price_kobo",
  stockQuantity: "stock_quantity",
  lowStockThreshold: "low_stock_threshold",
  weightGrams: "weight_grams",
  status: "status",
  isFeatured: "is_featured",
  isNew: "is_new",
  isFlashDeal: "is_flash_deal",
  flashDealEndsAt: "flash_deal_ends_at",
  metaTitle: "meta_title",
  metaDescription: "meta_description",
};

function productColumns(body) {
  const data = {};
  for (const [key, column] of Object.entries(PRODUCT_FIELDS)) {
    if (body[key] !== undefined) data[column] = body[key];
  }
  return data;
}

async function replaceRelations(client, productId, body) {
  if (Array.isArray(body.images)) {
    await client.query(`DELETE FROM product_images WHERE product_id = $1`, [productId]);
    let index = 0;
    for (const img of body.images) {
      await client.query(
        `INSERT INTO product_images (product_id, url, public_id, alt_text, sort_order, is_primary)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [productId, img.url, img.publicId || null, img.altText || null, img.sortOrder ?? index, index === 0]
      );
      index += 1;
    }
  }
  if (Array.isArray(body.specs)) {
    await client.query(`DELETE FROM product_specs WHERE product_id = $1`, [productId]);
    let index = 0;
    for (const spec of body.specs) {
      await client.query(
        `INSERT INTO product_specs (product_id, spec_key, spec_value, sort_order)
         VALUES ($1,$2,$3,$4)`,
        [productId, spec.key, spec.value, spec.sortOrder ?? index]
      );
      index += 1;
    }
  }
  if (Array.isArray(body.variants)) {
    await client.query(`DELETE FROM product_variants WHERE product_id = $1`, [productId]);
    for (const v of body.variants) {
      await client.query(
        `INSERT INTO product_variants (id, product_id, name, sku, price_kobo, stock_quantity, image_url, is_active)
         VALUES (COALESCE($1::uuid, gen_random_uuid()), $2,$3,$4,$5,$6,$7,$8)`,
        [v.id || null, productId, v.name, v.sku, v.priceKobo ?? null, v.stockQuantity, v.imageUrl || null, v.isActive]
      );
    }
  }
}

async function updateTable(table, id, data) {
  const keys = Object.keys(data);
  if (!keys.length) return;
  const sets = keys.map((key, i) => `${key} = $${i + 1}`);
  const params = keys.map((key) => data[key]);
  params.push(id);
  const { rowCount } = await pool.query(
    `UPDATE ${table} SET ${sets.join(", ")}, updated_at = now() WHERE id = $${params.length}`,
    params
  );
  if (!rowCount) throw ApiError.notFound("Not found");
}

function orderItem(i) {
  return {
    id: i.id,
    productId: i.product_id,
    variantId: i.variant_id,
    name: i.product_name,
    variantName: i.variant_name,
    sku: i.sku,
    unitPriceKobo: num(i.unit_price_kobo),
    quantity: i.quantity,
    lineTotalKobo: num(i.line_total_kobo),
    imageUrl: i.image_url,
  };
}

function mapAdminOrder(o) {
  const mapped = {
    id: o.id,
    orderNumber: o.order_number,
    userId: o.user_id,
    status: o.status,
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_method,
    deliveryMethod: o.delivery_method,
    subtotalKobo: num(o.subtotal_kobo),
    discountKobo: num(o.discount_kobo),
    deliveryFeeKobo: num(o.delivery_fee_kobo),
    totalKobo: num(o.total_kobo),
    couponCode: o.coupon_code,
    shippingFullName: o.shipping_full_name,
    shippingPhone: o.shipping_phone,
    shippingState: o.shipping_state,
    shippingCity: o.shipping_city,
    shippingStreet: o.shipping_street,
    shippingLandmark: o.shipping_landmark,
    customerEmail: o.customer_email,
    internalNotes: o.internal_notes,
    expiresAt: o.expires_at,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
  };
  if (o.items) mapped.items = o.items.map(orderItem);
  if (o.history) {
    mapped.history = o.history.map((h) => ({
      id: h.id,
      status: h.status,
      note: h.note,
      changedBy: h.changed_by,
      createdAt: h.created_at,
    }));
  }
  if (o.payments) {
    mapped.payments = o.payments.map((p) => ({
      id: p.id,
      provider: p.provider,
      reference: p.reference,
      amountKobo: num(p.amount_kobo),
      currency: p.currency,
      status: p.status,
      paidAt: p.paid_at,
      createdAt: p.created_at,
    }));
  }
  if (o.customer !== undefined) mapped.customer = o.customer;
  return mapped;
}

// --- dashboard -------------------------------------------------------------

router.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    const [
      products,
      customers,
      orders,
      revenue,
      recent,
      lowStock,
      topProducts,
    ] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'published')::int AS published,
                COUNT(*) FILTER (WHERE status = 'draft')::int AS draft,
                COUNT(*) FILTER (WHERE status <> 'archived' AND stock_quantity <= low_stock_threshold)::int AS low_stock
           FROM products`
      ),
      pool.query(`SELECT COUNT(*)::int AS total FROM profiles WHERE role = 'customer'`),
      pool.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'pending_payment')::int AS pending_payment,
                COUNT(*) FILTER (WHERE status = 'processing')::int AS processing,
                COUNT(*) FILTER (WHERE status = 'shipped')::int AS shipped,
                COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered
           FROM orders`
      ),
      pool.query(
        `SELECT COALESCE(SUM(total_kobo), 0) AS total_kobo,
                COUNT(*)::int AS paid_orders
           FROM orders WHERE payment_status = 'paid'`
      ),
      pool.query(`SELECT * FROM orders ORDER BY created_at DESC LIMIT 8`),
      pool.query(
        `SELECT id, name, slug, stock_quantity, low_stock_threshold
           FROM products WHERE status <> 'archived' AND stock_quantity <= low_stock_threshold
          ORDER BY stock_quantity ASC LIMIT 8`
      ),
      pool.query(
        `SELECT id, name, slug, sales_count, price_kobo
           FROM products WHERE status <> 'archived' ORDER BY sales_count DESC LIMIT 8`
      ),
    ]);

    res.json({
      products: products.rows[0],
      customers: customers.rows[0],
      orders: orders.rows[0],
      revenue: {
        totalKobo: num(revenue.rows[0].total_kobo),
        paidOrders: revenue.rows[0].paid_orders,
      },
      recentOrders: recent.rows.map(mapAdminOrder),
      lowStock: lowStock.rows,
      topProducts: topProducts.rows.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        salesCount: p.sales_count,
        priceKobo: num(p.price_kobo),
      })),
    });
  })
);

// --- products --------------------------------------------------------------

router.get(
  "/products",
  asyncHandler(async (req, res) => {
    const { page, limit } = paging(req.query);
    const statuses = ["draft", "published", "archived"];
    const status = statuses.includes(req.query.status) ? req.query.status : undefined;
    const result = await listProducts({
      includeUnpublished: true,
      includeCost: true,
      status,
      q: typeof req.query.q === "string" ? req.query.q.slice(0, 120) : undefined,
      lowStock: req.query.lowStock === "1" || req.query.lowStock === "true",
      page,
      limit,
      sort: "newest",
    });
    res.json({ ...result, page, limit });
  })
);

router.get(
  "/products/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    res.json({ product: await adminProduct(req.params.id) });
  })
);

router.post(
  "/products",
  validate({ body: productCreate }),
  asyncHandler(async (req, res) => {
    const body = req.body;
    const slug = body.slug || slugify(body.name);
    if (!slug) throw ApiError.badRequest("Enter a valid product name");

    const id = await withTransaction(async (client) => {
      const data = productColumns({ ...body, slug });
      const columns = Object.keys(data);
      const params = columns.map((c) => data[c]);
      const placeholders = columns.map((_, i) => `$${i + 1}`);
      const { rows } = await client.query(
        `INSERT INTO products (${columns.join(", ")}) VALUES (${placeholders.join(", ")}) RETURNING id`,
        params
      );
      const productId = rows[0].id;
      await replaceRelations(client, productId, body);
      if (body.stockQuantity > 0) {
        await client.query(
          `INSERT INTO stock_adjustments (product_id, change, reason, created_by)
           VALUES ($1,$2,$3,$4)`,
          [productId, body.stockQuantity, "Initial stock", req.user.id]
        );
      }
      return productId;
    });

    await writeActivity({
      actorId: req.user.id,
      action: "product.create",
      entity: "product",
      entityId: id,
      summary: `Created product ${body.name}`,
    });
    res.status(201).json({ product: await adminProduct(id) });
  })
);

router.patch(
  "/products/:id",
  validate({ params: idParam, body: productUpdate }),
  asyncHandler(async (req, res) => {
    const body = req.body;
    const { rows } = await pool.query(`SELECT id FROM products WHERE id = $1`, [req.params.id]);
    if (!rows[0]) throw ApiError.notFound("Product not found");

    await withTransaction(async (client) => {
      const data = productColumns(body);
      const keys = Object.keys(data);
      if (keys.length) {
        const sets = keys.map((key, i) => `${key} = $${i + 1}`);
        const params = keys.map((key) => data[key]);
        params.push(req.params.id);
        await client.query(
          `UPDATE products SET ${sets.join(", ")}, updated_at = now() WHERE id = $${params.length}`,
          params
        );
      }
      await replaceRelations(client, req.params.id, body);
    });

    await writeActivity({
      actorId: req.user.id,
      action: "product.update",
      entity: "product",
      entityId: req.params.id,
      summary: `Updated product ${body.name || req.params.id}`,
    });
    res.json({ product: await adminProduct(req.params.id) });
  })
);

router.post(
  "/products/:id/archive",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `UPDATE products SET status = 'archived', updated_at = now() WHERE id = $1
        RETURNING id, name`,
      [req.params.id]
    );
    if (!rows[0]) throw ApiError.notFound("Product not found");
    await writeActivity({
      actorId: req.user.id,
      action: "product.archive",
      entity: "product",
      entityId: rows[0].id,
      summary: `Archived ${rows[0].name}`,
    });
    res.json({ ok: true });
  })
);

router.post(
  "/products/:id/inventory",
  validate({ params: idParam, body: inventoryPatch }),
  asyncHandler(async (req, res) => {
    const { stockQuantity, lowStockThreshold, reason } = req.body;
    const product = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT id, stock_quantity FROM products WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      );
      if (!rows[0]) throw ApiError.notFound("Product not found");
      const change = stockQuantity - Number(rows[0].stock_quantity);
      await client.query(
        `UPDATE products SET stock_quantity = $1,
                low_stock_threshold = COALESCE($2, low_stock_threshold), updated_at = now()
          WHERE id = $3`,
        [stockQuantity, lowStockThreshold ?? null, req.params.id]
      );
      if (change !== 0) {
        await client.query(
          `INSERT INTO stock_adjustments (product_id, change, reason, created_by)
           VALUES ($1,$2,$3,$4)`,
          [req.params.id, change, reason, req.user.id]
        );
      }
      return rows[0];
    });

    await writeActivity({
      actorId: req.user.id,
      action: "product.inventory",
      entity: "product",
      entityId: req.params.id,
      summary: `Stock set to ${stockQuantity} (${reason})`,
    });
    res.json({ ok: true, product: await adminProduct(product.id) });
  })
);

// --- categories ------------------------------------------------------------

router.get(
  "/categories",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT * FROM categories ORDER BY sort_order ASC, name ASC`
    );
    res.json({ categories: rows });
  })
);

router.post(
  "/categories",
  validate({ body: categoryBody }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const slug = b.slug || slugify(b.name);
    const { rows } = await pool.query(
      `INSERT INTO categories (parent_id, name, slug, image_url, sort_order, is_active)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [b.parentId || null, b.name, slug, b.imageUrl || null, b.sortOrder, b.isActive]
    );
    res.status(201).json({ category: rows[0] });
  })
);

router.patch(
  "/categories/:id",
  validate({ params: idParam, body: categoryUpdate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const data = {};
    if (b.parentId !== undefined) data.parent_id = b.parentId;
    if (b.name !== undefined) data.name = b.name;
    if (b.slug !== undefined) data.slug = b.slug;
    if (b.imageUrl !== undefined) data.image_url = b.imageUrl;
    if (b.sortOrder !== undefined) data.sort_order = b.sortOrder;
    if (b.isActive !== undefined) data.is_active = b.isActive;
    await updateTable("categories", req.params.id, data);
    res.json({ ok: true });
  })
);

router.delete(
  "/categories/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(`DELETE FROM categories WHERE id = $1`, [req.params.id]);
    if (!rowCount) throw ApiError.notFound("Category not found");
    res.json({ ok: true });
  })
);

// --- brands ----------------------------------------------------------------

router.get(
  "/brands",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT * FROM brands ORDER BY name ASC`);
    res.json({ brands: rows });
  })
);

router.post(
  "/brands",
  validate({ body: brandBody }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const { rows } = await pool.query(
      `INSERT INTO brands (name, slug, logo_url, is_active) VALUES ($1,$2,$3,$4) RETURNING *`,
      [b.name, b.slug || slugify(b.name), b.logoUrl || null, b.isActive]
    );
    res.status(201).json({ brand: rows[0] });
  })
);

router.patch(
  "/brands/:id",
  validate({ params: idParam, body: brandUpdate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const data = {};
    if (b.name !== undefined) data.name = b.name;
    if (b.slug !== undefined) data.slug = b.slug;
    if (b.logoUrl !== undefined) data.logo_url = b.logoUrl;
    if (b.isActive !== undefined) data.is_active = b.isActive;
    await updateTable("brands", req.params.id, data);
    res.json({ ok: true });
  })
);

router.delete(
  "/brands/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(`DELETE FROM brands WHERE id = $1`, [req.params.id]);
    if (!rowCount) throw ApiError.notFound("Brand not found");
    res.json({ ok: true });
  })
);

// --- orders ----------------------------------------------------------------

router.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const { page, limit } = paging(req.query);
    const result = await listAdminOrders({
      status: typeof req.query.status === "string" ? req.query.status : undefined,
      payment_status:
        typeof req.query.paymentStatus === "string" ? req.query.paymentStatus : undefined,
      from: typeof req.query.from === "string" ? req.query.from : undefined,
      to: typeof req.query.to === "string" ? req.query.to : undefined,
      q: typeof req.query.q === "string" ? req.query.q.slice(0, 120) : undefined,
      page,
      limit,
    });
    res.json({
      orders: result.orders.map(mapAdminOrder),
      total: result.total,
      page,
      limit,
    });
  })
);

router.get(
  "/orders/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const order = await getAdminOrder(req.params.id);
    res.json({ order: mapAdminOrder(order) });
  })
);

router.patch(
  "/orders/:id/status",
  validate({ params: idParam, body: orderStatusBody }),
  asyncHandler(async (req, res) => {
    const { status, note, notify } = req.body;
    const result = await updateOrderStatus({
      orderId: req.params.id,
      status,
      note,
      actorId: req.user.id,
      notify,
    });
    await writeActivity({
      actorId: req.user.id,
      action: "order.status",
      entity: "order",
      entityId: req.params.id,
      summary: `Set status ${status}`,
    });
    res.json({ ok: true, changed: result.changed, status: result.order.status });
  })
);

router.patch(
  "/orders/:id/note",
  validate({ params: idParam, body: orderNoteBody }),
  asyncHandler(async (req, res) => {
    const order = await setInternalNote(req.params.id, req.body.note);
    res.json({ ok: true, internalNotes: order.internal_notes });
  })
);

router.post(
  "/orders/:id/mark-paid",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const order = await markOrderPaid({ orderId: req.params.id, actorId: req.user.id });
    await writeActivity({
      actorId: req.user.id,
      action: "order.mark_paid",
      entity: "order",
      entityId: req.params.id,
      summary: `Marked ${order.order_number} as paid`,
    });
    res.json({ ok: true, paymentStatus: "paid" });
  })
);

// --- customers -------------------------------------------------------------

router.get(
  "/customers",
  asyncHandler(async (req, res) => {
    const { page, limit, offset } = paging(req.query);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const term = `%${q}%`;
    const where = q
      ? `WHERE (p.full_name ILIKE $1 OR u.email ILIKE $1 OR COALESCE(p.phone,'') ILIKE $1)`
      : "";
    const countParams = q ? [term] : [];
    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*)::int AS count FROM profiles p JOIN "user" u ON u.id = p.user_id ${where}`,
      countParams
    );
    const params = q ? [term] : [];
    params.push(limit, offset);
    const { rows } = await pool.query(
      `SELECT p.user_id, p.full_name, p.phone, p.role, p.is_disabled, p.created_at, u.email,
              (SELECT COUNT(*)::int FROM orders o WHERE o.user_id = p.user_id) AS order_count,
              (SELECT COALESCE(SUM(o.total_kobo), 0) FROM orders o
                WHERE o.user_id = p.user_id AND o.payment_status = 'paid') AS total_spent_kobo
         FROM profiles p JOIN "user" u ON u.id = p.user_id
         ${where}
        ORDER BY p.created_at DESC
        LIMIT $${q ? 2 : 1} OFFSET $${q ? 3 : 2}`,
      params
    );
    res.json({
      customers: rows.map((c) => ({
        id: c.user_id,
        fullName: c.full_name,
        email: c.email,
        phone: c.phone,
        role: c.role,
        isDisabled: c.is_disabled,
        createdAt: c.created_at,
        orderCount: c.order_count,
        totalSpentKobo: num(c.total_spent_kobo),
      })),
      total: countRows[0].count,
      page,
      limit,
    });
  })
);

router.patch(
  "/customers/:id",
  validate({ params: userIdParam, body: adminUserPatch }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (b.role !== undefined) {
      if (req.user.role !== "super_admin") throw ApiError.forbidden("Only a super admin can change roles");
      if (req.params.id === req.user.id) throw ApiError.badRequest("You cannot change your own role");
    }
    if (b.isDisabled && req.params.id === req.user.id) {
      throw ApiError.badRequest("You cannot disable your own account");
    }
    const data = {};
    if (b.role !== undefined) data.role = b.role;
    if (b.isDisabled !== undefined) data.is_disabled = b.isDisabled;
    if (!Object.keys(data).length) return res.json({ ok: true });
    const { rowCount } = await pool.query(
      `UPDATE profiles SET role = COALESCE($1, role), is_disabled = COALESCE($2, is_disabled), updated_at = now()
        WHERE user_id = $3`,
      [data.role ?? null, data.is_disabled ?? null, req.params.id]
    );
    if (!rowCount) throw ApiError.notFound("Customer not found");
    await writeActivity({
      actorId: req.user.id,
      action: "customer.update",
      entity: "customer",
      entityId: req.params.id,
      summary: `Updated customer ${req.params.id}`,
    });
    res.json({ ok: true });
  })
);

// --- coupons ---------------------------------------------------------------

router.get(
  "/coupons",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT * FROM coupons ORDER BY created_at DESC`);
    res.json({ coupons: rows });
  })
);

router.post(
  "/coupons",
  validate({ body: couponBody }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const { rows } = await pool.query(
      `INSERT INTO coupons (
         code, type, value, min_order_kobo, max_discount_kobo, usage_limit,
         per_user_limit, starts_at, ends_at, is_active
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        b.code,
        b.type,
        b.value,
        b.minOrderKobo,
        b.maxDiscountKobo ?? null,
        b.usageLimit ?? null,
        b.perUserLimit,
        b.startsAt || null,
        b.endsAt || null,
        b.isActive,
      ]
    );
    res.status(201).json({ coupon: rows[0] });
  })
);

router.patch(
  "/coupons/:id",
  validate({ params: idParam, body: couponUpdate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const data = {};
    if (b.code !== undefined) data.code = b.code;
    if (b.type !== undefined) data.type = b.type;
    if (b.value !== undefined) data.value = b.value;
    if (b.minOrderKobo !== undefined) data.min_order_kobo = b.minOrderKobo;
    if (b.maxDiscountKobo !== undefined) data.max_discount_kobo = b.maxDiscountKobo;
    if (b.usageLimit !== undefined) data.usage_limit = b.usageLimit;
    if (b.perUserLimit !== undefined) data.per_user_limit = b.perUserLimit;
    if (b.startsAt !== undefined) data.starts_at = b.startsAt;
    if (b.endsAt !== undefined) data.ends_at = b.endsAt;
    if (b.isActive !== undefined) data.is_active = b.isActive;
    await updateTable("coupons", req.params.id, data);
    res.json({ ok: true });
  })
);

router.delete(
  "/coupons/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(`DELETE FROM coupons WHERE id = $1`, [req.params.id]);
    if (!rowCount) throw ApiError.notFound("Coupon not found");
    res.json({ ok: true });
  })
);

// --- delivery zones --------------------------------------------------------

router.get(
  "/delivery-zones",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT * FROM delivery_zones ORDER BY state ASC`);
    res.json({ zones: rows });
  })
);

router.post(
  "/delivery-zones",
  validate({ body: zoneBody }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const { rows } = await pool.query(
      `INSERT INTO delivery_zones (state, fee_kobo, estimated_days_min, estimated_days_max, is_active, cod_allowed)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [b.state, b.feeKobo, b.estimatedDaysMin, b.estimatedDaysMax, b.isActive, b.codAllowed]
    );
    res.status(201).json({ zone: rows[0] });
  })
);

router.patch(
  "/delivery-zones/:id",
  validate({ params: idParam, body: zoneUpdate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const data = {};
    if (b.state !== undefined) data.state = b.state;
    if (b.feeKobo !== undefined) data.fee_kobo = b.feeKobo;
    if (b.estimatedDaysMin !== undefined) data.estimated_days_min = b.estimatedDaysMin;
    if (b.estimatedDaysMax !== undefined) data.estimated_days_max = b.estimatedDaysMax;
    if (b.isActive !== undefined) data.is_active = b.isActive;
    if (b.codAllowed !== undefined) data.cod_allowed = b.codAllowed;
    await updateTable("delivery_zones", req.params.id, data);
    res.json({ ok: true });
  })
);

router.delete(
  "/delivery-zones/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(`DELETE FROM delivery_zones WHERE id = $1`, [req.params.id]);
    if (!rowCount) throw ApiError.notFound("Delivery zone not found");
    res.json({ ok: true });
  })
);

// --- banners ---------------------------------------------------------------

router.get(
  "/banners",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT * FROM banners ORDER BY sort_order ASC`);
    res.json({ banners: rows });
  })
);

router.post(
  "/banners",
  validate({ body: bannerBody }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const { rows } = await pool.query(
      `INSERT INTO banners (
         image_desktop_url, image_mobile_url, heading, subheading, button_text,
         button_link, sort_order, is_active, starts_at, ends_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        b.imageDesktopUrl || null,
        b.imageMobileUrl || null,
        b.heading,
        b.subheading,
        b.buttonText,
        b.buttonLink,
        b.sortOrder,
        b.isActive,
        b.startsAt || null,
        b.endsAt || null,
      ]
    );
    res.status(201).json({ banner: rows[0] });
  })
);

router.patch(
  "/banners/:id",
  validate({ params: idParam, body: bannerUpdate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const data = {};
    if (b.imageDesktopUrl !== undefined) data.image_desktop_url = b.imageDesktopUrl;
    if (b.imageMobileUrl !== undefined) data.image_mobile_url = b.imageMobileUrl;
    if (b.heading !== undefined) data.heading = b.heading;
    if (b.subheading !== undefined) data.subheading = b.subheading;
    if (b.buttonText !== undefined) data.button_text = b.buttonText;
    if (b.buttonLink !== undefined) data.button_link = b.buttonLink;
    if (b.sortOrder !== undefined) data.sort_order = b.sortOrder;
    if (b.isActive !== undefined) data.is_active = b.isActive;
    if (b.startsAt !== undefined) data.starts_at = b.startsAt;
    if (b.endsAt !== undefined) data.ends_at = b.endsAt;
    await updateTable("banners", req.params.id, data);
    res.json({ ok: true });
  })
);

router.delete(
  "/banners/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(`DELETE FROM banners WHERE id = $1`, [req.params.id]);
    if (!rowCount) throw ApiError.notFound("Banner not found");
    res.json({ ok: true });
  })
);

// --- pages -----------------------------------------------------------------

router.get(
  "/pages",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT * FROM pages ORDER BY slug ASC`);
    res.json({ pages: rows });
  })
);

router.post(
  "/pages",
  validate({ body: pageBody }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const { rows } = await pool.query(
      `INSERT INTO pages (slug, title, content, is_published, meta_title, meta_description)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [b.slug, b.title, b.content, b.isPublished, b.metaTitle, b.metaDescription]
    );
    res.status(201).json({ page: rows[0] });
  })
);

router.patch(
  "/pages/:id",
  validate({ params: idParam, body: pageUpdate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const data = {};
    if (b.slug !== undefined) data.slug = b.slug;
    if (b.title !== undefined) data.title = b.title;
    if (b.content !== undefined) data.content = b.content;
    if (b.isPublished !== undefined) data.is_published = b.isPublished;
    if (b.metaTitle !== undefined) data.meta_title = b.metaTitle;
    if (b.metaDescription !== undefined) data.meta_description = b.metaDescription;
    await updateTable("pages", req.params.id, data);
    res.json({ ok: true });
  })
);

router.delete(
  "/pages/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(`DELETE FROM pages WHERE id = $1`, [req.params.id]);
    if (!rowCount) throw ApiError.notFound("Page not found");
    res.json({ ok: true });
  })
);

// --- faqs ------------------------------------------------------------------

router.get(
  "/faqs",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT * FROM faqs ORDER BY sort_order ASC, created_at ASC`);
    res.json({ faqs: rows });
  })
);

router.post(
  "/faqs",
  validate({ body: faqBody }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const { rows } = await pool.query(
      `INSERT INTO faqs (question, answer, sort_order, is_active) VALUES ($1,$2,$3,$4) RETURNING *`,
      [b.question, b.answer, b.sortOrder, b.isActive]
    );
    res.status(201).json({ faq: rows[0] });
  })
);

router.patch(
  "/faqs/:id",
  validate({ params: idParam, body: faqUpdate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const data = {};
    if (b.question !== undefined) data.question = b.question;
    if (b.answer !== undefined) data.answer = b.answer;
    if (b.sortOrder !== undefined) data.sort_order = b.sortOrder;
    if (b.isActive !== undefined) data.is_active = b.isActive;
    await updateTable("faqs", req.params.id, data);
    res.json({ ok: true });
  })
);

router.delete(
  "/faqs/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(`DELETE FROM faqs WHERE id = $1`, [req.params.id]);
    if (!rowCount) throw ApiError.notFound("FAQ not found");
    res.json({ ok: true });
  })
);

// --- home sections ---------------------------------------------------------

router.get(
  "/home-sections",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT * FROM home_sections ORDER BY sort_order ASC`);
    res.json({ sections: rows });
  })
);

router.patch(
  "/home-sections/:id",
  validate({ params: idParam, body: homeSectionBody }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const data = {};
    if (b.title !== undefined) data.title = b.title;
    if (b.isEnabled !== undefined) data.is_enabled = b.isEnabled;
    if (b.sortOrder !== undefined) data.sort_order = b.sortOrder;
    await updateTable("home_sections", req.params.id, data);
    res.json({ ok: true });
  })
);

// --- trust badges ----------------------------------------------------------

router.get(
  "/trust-badges",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT * FROM trust_badges ORDER BY sort_order ASC`);
    res.json({ trustBadges: rows });
  })
);

router.post(
  "/trust-badges",
  validate({ body: trustBadgeBody }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const { rows } = await pool.query(
      `INSERT INTO trust_badges (icon, title, description, sort_order, is_active)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [b.icon || null, b.title, b.description || null, b.sortOrder, b.isActive]
    );
    res.status(201).json({ trustBadge: rows[0] });
  })
);

router.patch(
  "/trust-badges/:id",
  validate({ params: idParam, body: trustBadgeUpdate }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const data = {};
    if (b.icon !== undefined) data.icon = b.icon;
    if (b.title !== undefined) data.title = b.title;
    if (b.description !== undefined) data.description = b.description;
    if (b.sortOrder !== undefined) data.sort_order = b.sortOrder;
    if (b.isActive !== undefined) data.is_active = b.isActive;
    await updateTable("trust_badges", req.params.id, data);
    res.json({ ok: true });
  })
);

router.delete(
  "/trust-badges/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(`DELETE FROM trust_badges WHERE id = $1`, [req.params.id]);
    if (!rowCount) throw ApiError.notFound("Trust badge not found");
    res.json({ ok: true });
  })
);

// --- settings --------------------------------------------------------------

router.get(
  "/settings",
  asyncHandler(async (_req, res) => {
    res.json(await getAdminSettings());
  })
);

router.patch(
  "/settings",
  requireSuperAdmin,
  validate({ body: settingsBody }),
  asyncHandler(async (req, res) => {
    const { public: publicSettings, private: privateSettings } = req.body;
    const next = await upsertSettings({ publicSettings, privateSettings });
    await writeActivity({
      actorId: req.user.id,
      action: "settings.update",
      entity: "settings",
      entityId: "1",
      summary: "Updated site settings",
    });
    res.json(next);
  })
);

// --- messages / newsletter / activity -------------------------------------

router.get(
  "/messages",
  asyncHandler(async (req, res) => {
    const { page, limit, offset } = paging(req.query);
    const { rows: countRows } = await pool.query(`SELECT COUNT(*)::int AS count FROM contact_messages`);
    const { rows } = await pool.query(
      `SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    res.json({ messages: rows, total: countRows[0].count, page, limit });
  })
);

router.patch(
  "/messages/:id/read",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(
      `UPDATE contact_messages SET is_read = true WHERE id = $1`,
      [req.params.id]
    );
    if (!rowCount) throw ApiError.notFound("Message not found");
    res.json({ ok: true });
  })
);

router.delete(
  "/messages/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(`DELETE FROM contact_messages WHERE id = $1`, [req.params.id]);
    if (!rowCount) throw ApiError.notFound("Message not found");
    res.json({ ok: true });
  })
);

router.get(
  "/newsletter",
  asyncHandler(async (req, res) => {
    const { page, limit, offset } = paging(req.query);
    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*)::int AS count FROM newsletter_subscribers`
    );
    const { rows } = await pool.query(
      `SELECT * FROM newsletter_subscribers ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    res.json({ subscribers: rows, total: countRows[0].count, page, limit });
  })
);

router.delete(
  "/newsletter/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(
      `DELETE FROM newsletter_subscribers WHERE id = $1`,
      [req.params.id]
    );
    if (!rowCount) throw ApiError.notFound("Subscriber not found");
    res.json({ ok: true });
  })
);

router.get(
  "/activity",
  asyncHandler(async (req, res) => {
    const { page, limit, offset } = paging(req.query);
    const { rows: countRows } = await pool.query(`SELECT COUNT(*)::int AS count FROM activity_log`);
    const { rows } = await pool.query(
      `SELECT * FROM activity_log ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    res.json({ activity: rows, total: countRows[0].count, page, limit });
  })
);

router.get(
  "/deletion-requests",
  asyncHandler(async (req, res) => {
    const { page, limit, offset } = paging(req.query);
    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*)::int AS count FROM account_deletion_requests`
    );
    const { rows } = await pool.query(
      `SELECT d.*, p.full_name, u.email
         FROM account_deletion_requests d
         JOIN profiles p ON p.user_id = d.user_id
         JOIN "user" u ON u.id = d.user_id
        ORDER BY d.created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    res.json({ requests: rows, total: countRows[0].count, page, limit });
  })
);

router.patch(
  "/deletion-requests/:id",
  validate({ params: idParam, body: deletionRequestPatch }),
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query(
      `UPDATE account_deletion_requests SET status = $1 WHERE id = $2`,
      [req.body.status, req.params.id]
    );
    if (!rowCount) throw ApiError.notFound("Request not found");
    res.json({ ok: true });
  })
);

export default router;
