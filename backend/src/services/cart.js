import { pool } from "../config/db.js";
import { ApiError } from "../utils/errors.js";

/**
 * Resolve client cart lines against the database. This is the ONLY place prices
 * are derived for cart previews and coupon previews; the client never supplies
 * a price. When `checkStock` is true, insufficient stock is reported as a
 * failure instead of being silently clamped.
 */
export async function resolveCartLines(items, { db = pool, checkStock = false } = {}) {
  const productIds = [...new Set(items.map((i) => i.productId))];
  const variantIds = [...new Set(items.map((i) => i.variantId).filter(Boolean))];

  const [prodRes, varRes, imgRes] = await Promise.all([
    db.query(
      `SELECT id, name, slug, sku, price_kobo, stock_quantity, status
         FROM products WHERE id = ANY($1::uuid[])`,
      [productIds]
    ),
    variantIds.length
      ? db.query(
          `SELECT id, product_id, name, sku, price_kobo, stock_quantity, image_url, is_active
             FROM product_variants WHERE id = ANY($1::uuid[])`,
          [variantIds]
        )
      : Promise.resolve({ rows: [] }),
    db.query(
      `SELECT DISTINCT ON (product_id) product_id, url, alt_text
         FROM product_images WHERE product_id = ANY($1::uuid[])
        ORDER BY product_id, is_primary DESC, sort_order ASC`,
      [productIds]
    ),
  ]);

  const products = new Map(prodRes.rows.map((p) => [p.id, p]));
  const variants = new Map(varRes.rows.map((v) => [v.id, v]));
  const images = new Map(imgRes.rows.map((i) => [i.product_id, i]));

  const lines = [];
  const failures = [];
  let subtotal = 0;

  for (const item of items) {
    const product = products.get(item.productId);
    if (!product || product.status !== "published") {
      failures.push({ productId: item.productId, reason: "Product is unavailable" });
      continue;
    }
    let unitPrice = Number(product.price_kobo);
    let available = Number(product.stock_quantity);
    let variant = null;
    let sku = product.sku;
    let variantName = null;
    let imageUrl = images.get(product.id)?.url || null;

    if (item.variantId) {
      variant = variants.get(item.variantId);
      if (!variant || variant.product_id !== product.id || !variant.is_active) {
        failures.push({ productId: item.productId, reason: "Selected option is unavailable" });
        continue;
      }
      if (variant.price_kobo != null) unitPrice = Number(variant.price_kobo);
      available = Number(variant.stock_quantity);
      sku = variant.sku;
      variantName = variant.name;
      if (variant.image_url) imageUrl = variant.image_url;
    }

    if (checkStock && available < item.quantity) {
      failures.push({
        productId: item.productId,
        reason: available <= 0 ? "Out of stock" : `Only ${available} left`,
      });
      continue;
    }

    const lineTotal = unitPrice * item.quantity;
    subtotal += lineTotal;
    lines.push({
      productId: product.id,
      variantId: variant ? variant.id : null,
      name: product.name,
      slug: product.slug,
      variantName,
      sku,
      unitPriceKobo: unitPrice,
      quantity: item.quantity,
      lineTotalKobo: lineTotal,
      imageUrl,
      availableStock: available,
    });
  }

  return { lines, failures, subtotalKobo: subtotal };
}

function mapLine(row) {
  const unit =
    row.variant_price_kobo != null ? Number(row.variant_price_kobo) : Number(row.product_price_kobo);
  return {
    productId: row.product_id,
    variantId: row.variant_id,
    name: row.product_name,
    slug: row.product_slug,
    variantName: row.variant_name,
    sku: row.variant_sku || row.product_sku,
    unitPriceKobo: unit,
    quantity: row.quantity,
    lineTotalKobo: unit * row.quantity,
    imageUrl: row.variant_image_url || row.product_image_url,
    availableStock:
      row.variant_price_kobo != null
        ? Number(row.variant_stock)
        : Number(row.product_stock),
    productStatus: row.product_status,
    variantActive: row.variant_active,
  };
}

/** Read a user's persisted cart, re-priced from live data. */
export async function getUserCart(userId) {
  const { rows } = await pool.query(
    `SELECT ci.product_id, ci.variant_id, ci.quantity,
            p.name AS product_name, p.slug AS product_slug, p.sku AS product_sku,
            p.price_kobo AS product_price_kobo, p.stock_quantity AS product_stock,
            p.status AS product_status,
            pv.name AS variant_name, pv.sku AS variant_sku,
            pv.price_kobo AS variant_price_kobo, pv.stock_quantity AS variant_stock,
            pv.image_url AS variant_image_url, pv.is_active AS variant_active,
            pi.url AS product_image_url
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       LEFT JOIN product_variants pv ON pv.id = ci.variant_id
       LEFT JOIN LATERAL (
         SELECT url FROM product_images
          WHERE product_id = p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1
       ) pi ON true
      WHERE ci.user_id = $1
      ORDER BY ci.created_at ASC`,
    [userId]
  );
  const items = rows.map(mapLine);
  const subtotalKobo = items.reduce((sum, i) => sum + i.lineTotalKobo, 0);
  return { items, subtotalKobo, count: items.reduce((n, i) => n + i.quantity, 0) };
}

export function assertNoFailures(failures) {
  if (failures.length) {
    throw new ApiError(409, "stock_unavailable", "Some items are unavailable", failures);
  }
}
