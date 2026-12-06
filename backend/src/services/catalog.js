import { pool } from "../config/db.js";
import { ApiError } from "../utils/errors.js";

const SORTS = {
  newest: "p.created_at DESC",
  price_asc: "p.price_kobo ASC",
  price_desc: "p.price_kobo DESC",
  popular: "p.sales_count DESC, p.created_at DESC",
  name_asc: "p.name ASC",
};

/** Fetch images/specs/variants for a set of products and return a map. */
export async function loadRelations(productIds) {
  if (!productIds.length) return { images: new Map(), specs: new Map(), variants: new Map() };
  const [imgs, specs, variants] = await Promise.all([
    pool.query(
      `SELECT product_id, url, alt_text, is_primary, sort_order
         FROM product_images WHERE product_id = ANY($1::uuid[])
        ORDER BY is_primary DESC, sort_order ASC`,
      [productIds]
    ),
    pool.query(
      `SELECT product_id, spec_key, spec_value, sort_order
         FROM product_specs WHERE product_id = ANY($1::uuid[])
        ORDER BY sort_order ASC, spec_key ASC`,
      [productIds]
    ),
    pool.query(
      `SELECT id, product_id, name, sku, price_kobo, stock_quantity, image_url, is_active
         FROM product_variants WHERE product_id = ANY($1::uuid[])
        ORDER BY name ASC`,
      [productIds]
    ),
  ]);
  const group = (rows, key) => {
    const map = new Map();
    for (const r of rows) {
      if (!map.has(r[key])) map.set(r[key], []);
      map.get(r[key]).push(r);
    }
    return map;
  };
  return {
    images: group(imgs.rows, "product_id"),
    specs: group(specs.rows, "product_id"),
    variants: group(variants.rows, "product_id"),
  };
}

/** Shape a DB product row (+relations) into the public API product. */
export function mapProduct(row, rel = { images: [], specs: [], variants: [] }, { includeCost = false } = {}) {
  const variants = (rel.variants || []).map((v) => ({
    id: v.id,
    name: v.name,
    sku: v.sku,
    priceKobo: v.price_kobo != null ? Number(v.price_kobo) : null,
    stockQuantity: Number(v.stock_quantity),
    imageUrl: v.image_url,
    isActive: v.is_active,
  }));
  const hasVariants = variants.some((v) => v.isActive);
  const inStock = hasVariants
    ? variants.some((v) => v.isActive && v.stockQuantity > 0)
    : Number(row.stock_quantity) > 0;

  const product = {
    id: row.id,
    name: row.name,
    slug: row.slug,
    sku: row.sku,
    shortDescription: row.short_description || "",
    description: row.description || "",
    priceKobo: Number(row.price_kobo),
    compareAtPriceKobo: row.compare_at_price_kobo != null ? Number(row.compare_at_price_kobo) : null,
    stockQuantity: Number(row.stock_quantity),
    lowStockThreshold: Number(row.low_stock_threshold),
    status: row.status,
    isFeatured: row.is_featured,
    isNew: row.is_new,
    isFlashDeal: row.is_flash_deal,
    flashDealEndsAt: row.flash_deal_ends_at,
    salesCount: Number(row.sales_count),
    metaTitle: row.meta_title || "",
    metaDescription: row.meta_description || "",
    brand: row.brand_id ? { id: row.brand_id, name: row.brand_name, slug: row.brand_slug } : null,
    category: row.category_id
      ? { id: row.category_id, name: row.category_name, slug: row.category_slug, parentId: row.category_parent_id || null }
      : null,
    images: (rel.images || []).map((i) => ({
      url: i.url,
      altText: i.alt_text || "",
      isPrimary: i.is_primary,
      sortOrder: i.sort_order,
    })),
    specs: (rel.specs || []).map((s) => ({ key: s.spec_key, value: s.spec_value, sortOrder: s.sort_order })),
    variants,
    inStock,
  };
  if (includeCost) product.costPriceKobo = row.cost_price_kobo != null ? Number(row.cost_price_kobo) : null;
  return product;
}

export const SELECT_PRODUCT = `
  SELECT p.*, b.name AS brand_name, b.slug AS brand_slug,
         c.name AS category_name, c.slug AS category_slug, c.parent_id AS category_parent_id
    FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN categories c ON c.id = p.category_id`;

/** Public product list with filters + pagination. */
export async function listProducts(filters = {}) {
  const {
    q, category, brand, minPriceKobo, maxPriceKobo, inStock, featured, flash, isNew, lowStock,
    sort = "newest", page = 1, limit = 24, includeUnpublished = false, status, includeCost = false,
  } = filters;

  const where = [];
  const params = [];

  if (!includeUnpublished) where.push(`p.status = 'published'`);
  else if (status) {
    params.push(status);
    where.push(`p.status = $${params.length}`);
  }
  if (q) {
    params.push(q);
    where.push(`(p.search_vector @@ websearch_to_tsquery('english', $${params.length})
                 OR p.name ILIKE '%' || $${params.length} || '%')`);
  }
  if (category) {
    params.push(category);
    where.push(`p.category_id IN (
      SELECT id FROM categories WHERE slug = $${params.length}
      UNION SELECT c2.id FROM categories c2 JOIN categories c1 ON c2.parent_id = c1.id
      WHERE c1.slug = $${params.length})`);
  }
  if (brand) {
    params.push(brand);
    where.push(`b.slug = $${params.length}`);
  }
  if (minPriceKobo != null) {
    params.push(minPriceKobo);
    where.push(`p.price_kobo >= $${params.length}`);
  }
  if (maxPriceKobo != null) {
    params.push(maxPriceKobo);
    where.push(`p.price_kobo <= $${params.length}`);
  }
  if (inStock) where.push(`p.stock_quantity > 0`);
  if (featured) where.push(`p.is_featured = true`);
  if (flash) where.push(`p.is_flash_deal = true AND (p.flash_deal_ends_at IS NULL OR p.flash_deal_ends_at > now())`);
  if (isNew) where.push(`p.is_new = true`);
  if (lowStock) where.push(`p.stock_quantity <= p.low_stock_threshold`);

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const orderSql = SORTS[sort] || SORTS.newest;
  const offset = (page - 1) * limit;

  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS count FROM products p
       LEFT JOIN brands b ON b.id = p.brand_id ${whereSql}`,
    params
  );
  const total = countRes.rows[0].count;

  params.push(limit, offset);
  const { rows } = await pool.query(
    `${SELECT_PRODUCT} ${whereSql} ORDER BY ${orderSql}
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const rel = await loadRelations(rows.map((r) => r.id));
  const products = rows.map((r) =>
    mapProduct(
      r,
      {
        images: rel.images.get(r.id) || [],
        specs: rel.specs.get(r.id) || [],
        variants: rel.variants.get(r.id) || [],
      },
      { includeCost }
    )
  );
  return { products, total, page, limit };
}

export async function getProductBySlug(slug, { includeUnpublished = false, includeCost = false } = {}) {
  const { rows } = await pool.query(
    `${SELECT_PRODUCT} WHERE p.slug = $1 ${includeUnpublished ? "" : "AND p.status = 'published'"}`,
    [slug]
  );
  const row = rows[0];
  if (!row) throw ApiError.notFound("Product not found");
  const rel = await loadRelations([row.id]);
  return mapProduct(
    row,
    {
      images: rel.images.get(row.id) || [],
      specs: rel.specs.get(row.id) || [],
      variants: rel.variants.get(row.id) || [],
    },
    { includeCost }
  );
}

export async function getRelatedProducts(productId, categoryId, limit = 8) {
  const { rows } = await pool.query(
    `${SELECT_PRODUCT} WHERE p.status = 'published' AND p.id <> $1
       AND ($2::uuid IS NULL OR p.category_id = $2)
      ORDER BY p.sales_count DESC LIMIT $3`,
    [productId, categoryId, limit]
  );
  const rel = await loadRelations(rows.map((r) => r.id));
  return rows.map((r) =>
    mapProduct(r, {
      images: rel.images.get(r.id) || [],
      specs: [],
      variants: rel.variants.get(r.id) || [],
    })
  );
}

/** Flat + nested category tree for navigation and filters. */
export async function getCategoryTree() {
  const { rows } = await pool.query(
    `SELECT id, parent_id, name, slug, image_url, sort_order
       FROM categories WHERE is_active = true ORDER BY sort_order ASC, name ASC`
  );
  const byParent = new Map();
  for (const c of rows) {
    const key = c.parent_id || "root";
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push({
      id: c.id,
      name: c.name,
      slug: c.slug,
      imageUrl: c.image_url,
      children: [],
    });
  }
  const attach = (nodes) => {
    for (const node of nodes) {
      const kids = byParent.get(node.id);
      if (kids) {
        node.children = kids;
        attach(kids);
      }
    }
    return nodes;
  };
  return attach(byParent.get("root") || []);
}
