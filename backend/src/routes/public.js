import { Router } from "express";
import { pool } from "../config/db.js";
import { env, isProd } from "../config/env.js";
import { asyncHandler } from "../utils/errors.js";
import { ApiError } from "../utils/errors.js";
import { sanitizePlainText } from "../utils/sanitize.js";
import { verifyTurnstile } from "../utils/turnstile.js";
import { validate } from "../middleware/validate.js";
import { contactMessage, newsletterSignup, orderTrack } from "../validators/schemas.js";
import { formsLimiter } from "../middleware/rateLimits.js";
import { getPublicSettings } from "../services/settings.js";
import { listProducts, getProductBySlug, getRelatedProducts, getCategoryTree } from "../services/catalog.js";
import { sendContactMessage } from "../services/emails.js";
import { logger } from "../utils/logger.js";

const router = Router();

router.get("/health", (_req, res) => {
  res.json({ ok: true, service: "king-communications", time: new Date().toISOString() });
});

router.get(
  "/settings/public",
  asyncHandler(async (_req, res) => {
    res.json({ settings: await getPublicSettings() });
  })
);

router.get(
  "/home",
  asyncHandler(async (_req, res) => {
    const [settings, banners, sections, featured, flash, fresh, best, brands, badges, categories] =
      await Promise.all([
        getPublicSettings(),
        pool.query(
          `SELECT id, image_desktop_url, image_mobile_url, heading, subheading, button_text, button_link, sort_order
             FROM banners WHERE is_active = true
               AND (starts_at IS NULL OR starts_at <= now())
               AND (ends_at IS NULL OR ends_at >= now())
             ORDER BY sort_order ASC`
        ),
        pool.query(`SELECT key, title, sort_order FROM home_sections WHERE is_enabled = true ORDER BY sort_order ASC`),
        listProducts({ featured: true, limit: 8, sort: "popular" }),
        listProducts({ flash: true, limit: 8 }),
        listProducts({ isNew: true, limit: 8 }),
        listProducts({ limit: 8, sort: "popular" }),
        pool.query(`SELECT id, name, slug, logo_url FROM brands WHERE is_active = true ORDER BY name ASC`),
        pool.query(`SELECT id, icon, title, description FROM trust_badges WHERE is_active = true ORDER BY sort_order ASC`),
        getCategoryTree(),
      ]);

    res.json({
      settings,
      banners: banners.rows.map((b) => ({
        id: b.id,
        imageDesktopUrl: b.image_desktop_url,
        imageMobileUrl: b.image_mobile_url,
        heading: b.heading,
        subheading: b.subheading,
        buttonText: b.button_text,
        buttonLink: b.button_link,
      })),
      sections: sections.rows,
      categories,
      brands: brands.rows.map((b) => ({ id: b.id, name: b.name, slug: b.slug, logoUrl: b.logo_url })),
      trustBadges: badges.rows,
      featured: featured.products,
      flashDeals: flash.products,
      newArrivals: fresh.products,
      bestSellers: best.products,
    });
  })
);

router.get("/categories", asyncHandler(async (_req, res) => {
  res.json({ categories: await getCategoryTree() });
}));

router.get("/brands", asyncHandler(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT id, name, slug, logo_url FROM brands WHERE is_active = true ORDER BY name ASC`
  );
  res.json({ brands: rows.map((b) => ({ id: b.id, name: b.name, slug: b.slug, logoUrl: b.logo_url })) });
}));

router.get(
  "/products",
  asyncHandler(async (req, res) => {
    const q = req.query;
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(60, Math.max(1, Number(q.limit) || 24));
    const toBool = (v) => v === "1" || v === "true";
    const result = await listProducts({
      q: typeof q.q === "string" ? q.q.slice(0, 120) : undefined,
      category: typeof q.category === "string" ? q.category : undefined,
      brand: typeof q.brand === "string" ? q.brand : undefined,
      minPriceKobo: q.minPriceKobo != null ? Number(q.minPriceKobo) : undefined,
      maxPriceKobo: q.maxPriceKobo != null ? Number(q.maxPriceKobo) : undefined,
      inStock: toBool(q.inStock),
      featured: toBool(q.featured),
      flash: toBool(q.flash),
      isNew: toBool(q.new),
      sort: typeof q.sort === "string" ? q.sort : "newest",
      page,
      limit,
    });
    res.json(result);
  })
);

router.get(
  "/products/:slug/related",
  asyncHandler(async (req, res) => {
    const product = await getProductBySlug(req.params.slug);
    const related = await getRelatedProducts(product.id, product.category?.id || null, 8);
    res.json({ products: related });
  })
);

router.get(
  "/products/:slug",
  asyncHandler(async (req, res) => {
    res.json({ product: await getProductBySlug(req.params.slug) });
  })
);

router.get("/delivery-zones", asyncHandler(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT state, fee_kobo, estimated_days_min, estimated_days_max, cod_allowed
       FROM delivery_zones WHERE is_active = true ORDER BY state ASC`
  );
  res.json({
    zones: rows.map((z) => ({
      state: z.state,
      feeKobo: Number(z.fee_kobo),
      estimatedDaysMin: z.estimated_days_min,
      estimatedDaysMax: z.estimated_days_max,
      codAllowed: z.cod_allowed,
    })),
  });
}));

router.get("/banners", asyncHandler(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT id, image_desktop_url, image_mobile_url, heading, subheading, button_text, button_link
       FROM banners WHERE is_active = true
         AND (starts_at IS NULL OR starts_at <= now())
         AND (ends_at IS NULL OR ends_at >= now())
       ORDER BY sort_order ASC`
  );
  res.json({
    banners: rows.map((b) => ({
      id: b.id,
      imageDesktopUrl: b.image_desktop_url,
      imageMobileUrl: b.image_mobile_url,
      heading: b.heading,
      subheading: b.subheading,
      buttonText: b.button_text,
      buttonLink: b.button_link,
    })),
  });
}));

router.get("/pages/:slug", asyncHandler(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT slug, title, content, meta_title, meta_description
       FROM pages WHERE slug = $1 AND is_published = true`,
    [req.params.slug]
  );
  if (!rows[0]) throw ApiError.notFound("Page not found");
  res.json({
    page: {
      slug: rows[0].slug,
      title: rows[0].title,
      content: rows[0].content,
      metaTitle: rows[0].meta_title,
      metaDescription: rows[0].meta_description,
    },
  });
}));

router.get("/faqs", asyncHandler(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT id, question, answer FROM faqs WHERE is_active = true ORDER BY sort_order ASC, created_at ASC`
  );
  res.json({ faqs: rows });
}));

router.get("/trust-badges", asyncHandler(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT id, icon, title, description FROM trust_badges WHERE is_active = true ORDER BY sort_order ASC`
  );
  res.json({ trustBadges: rows });
}));

router.post(
  "/newsletter",
  validate({ body: newsletterSignup }),
  asyncHandler(async (req, res) => {
    const { email, turnstileToken } = req.body;
    const human = await verifyTurnstile(turnstileToken, req.ip);
    if (!human && isProd) throw ApiError.badRequest("Please complete the verification");
    await pool.query(
      `INSERT INTO newsletter_subscribers (email) VALUES (lower($1)) ON CONFLICT (email) DO NOTHING`,
      [email]
    );
    res.status(201).json({ ok: true, message: "You are subscribed." });
  })
);

router.post(
  "/contact",
  validate({ body: contactMessage }),
  asyncHandler(async (req, res) => {
    const { name, email, phone, subject, message, turnstileToken } = req.body;
    const human = await verifyTurnstile(turnstileToken, req.ip);
    if (!human && isProd) throw ApiError.badRequest("Please complete the verification");

    const clean = {
      name: sanitizePlainText(name),
      email: email.toLowerCase(),
      phone: sanitizePlainText(phone || ""),
      subject: sanitizePlainText(subject || ""),
      message: sanitizePlainText(message),
    };
    const { rows } = await pool.query(
      `INSERT INTO contact_messages (name, email, phone, subject, message)
       VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [clean.name, clean.email, clean.phone, clean.subject, clean.message]
    );

    const settings = await getPublicSettings();
    const admins = String(settings.contact?.adminEmails || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (admins.length) {
      sendContactMessage({ to: admins, message: clean }).catch((err) =>
        logger.error({ err }, "Contact email failed")
      );
    }
    res.status(201).json({ ok: true, id: rows[0].id });
  })
);

router.post(
  "/track-order",
  formsLimiter,
  validate({ body: orderTrack }),
  asyncHandler(async (req, res) => {
    const { orderNumber, email } = req.body;
    const { rows } = await pool.query(
      `SELECT o.id, o.order_number, o.status, o.payment_status, o.created_at, o.total_kobo,
              o.shipping_city, o.shipping_state, o.delivery_method
         FROM orders o
        WHERE o.order_number = $1 AND lower(o.customer_email) = lower($2)`,
      [orderNumber.toUpperCase(), email]
    );
    const order = rows[0];
    if (!order) throw ApiError.notFound("No order matches those details");
    const [items, history] = await Promise.all([
      pool.query(
        `SELECT product_name, variant_name, quantity, line_total_kobo, image_url
           FROM order_items WHERE order_id = $1 ORDER BY id`,
        [order.id]
      ),
      pool.query(
        `SELECT status, note, created_at FROM order_status_history
          WHERE order_id = $1 ORDER BY created_at ASC`,
        [order.id]
      ),
    ]);
    res.json({
      order: {
        orderNumber: order.order_number,
        status: order.status,
        paymentStatus: order.payment_status,
        createdAt: order.created_at,
        totalKobo: Number(order.total_kobo),
        city: order.shipping_city,
        state: order.shipping_state,
        deliveryMethod: order.delivery_method,
        items: items.rows.map((i) => ({
          name: i.product_name,
          variantName: i.variant_name,
          quantity: i.quantity,
          lineTotalKobo: Number(i.line_total_kobo),
          imageUrl: i.image_url,
        })),
        history: history.rows,
      },
    });
  })
);

router.get(
  "/sitemap.xml",
  asyncHandler(async (_req, res) => {
    const base = env.SITE_ORIGIN.replace(/\/+$/, "");
    const [products, categories, pages] = await Promise.all([
      pool.query(`SELECT slug, updated_at FROM products WHERE status = 'published'`),
      pool.query(`SELECT slug FROM categories WHERE is_active = true`),
      pool.query(`SELECT slug FROM pages WHERE is_published = true`),
    ]);
    const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const urls = [
      { loc: "/", priority: "1.0" },
      { loc: "/shop.html", priority: "0.9" },
      { loc: "/contact.html", priority: "0.5" },
      { loc: "/track-order.html", priority: "0.4" },
      ...categories.rows.map((c) => ({ loc: `/shop.html?category=${c.slug}`, priority: "0.8" })),
      ...products.rows.map((p) => ({ loc: `/product.html?slug=${p.slug}`, priority: "0.7", lastmod: p.updated_at })),
      ...pages.rows.map((p) => ({ loc: `/page.html?slug=${p.slug}`, priority: "0.4" })),
    ];
    const body = urls
      .map((u) => {
        const lastmod = u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString()}</lastmod>` : "";
        return `  <url><loc>${esc(base + u.loc)}</loc>${lastmod}<priority>${u.priority}</priority></url>`;
      })
      .join("\n");
    res.type("application/xml").send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
    );
  })
);

export default router;
