import "dotenv/config";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.join(__dirname, "..", "..", "sitemap.xml");
const base = (process.env.SITE_ORIGIN || "http://localhost:5500").replace(/\/+$/, "");

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined,
});

function esc(s) {
  return String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function main() {
  await client.connect();
  const [products, categories, pages] = await Promise.all([
    client.query("SELECT slug, updated_at FROM products WHERE status = 'published'"),
    client.query("SELECT slug FROM categories WHERE is_active = true"),
    client.query("SELECT slug FROM pages WHERE is_published = true"),
  ]);

  const urls = [
    { loc: "/", priority: "1.0" },
    { loc: "/shop.html", priority: "0.9" },
    { loc: "/contact.html", priority: "0.5" },
    { loc: "/track-order.html", priority: "0.4" },
  ];
  for (const c of categories.rows) urls.push({ loc: `/shop.html?category=${c.slug}`, priority: "0.8" });
  for (const p of products.rows) urls.push({ loc: `/product.html?slug=${p.slug}`, priority: "0.7", lastmod: p.updated_at });
  for (const p of pages.rows) urls.push({ loc: `/page.html?slug=${p.slug}`, priority: "0.4" });

  const body = urls
    .map((u) => {
      const lastmod = u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString()}</lastmod>` : "";
      return `  <url><loc>${esc(base + u.loc)}</loc>${lastmod}<priority>${u.priority}</priority></url>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
  await writeFile(outPath, xml, "utf8");
  console.log(`Wrote ${urls.length} URLs to ${outPath}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.end().catch(() => {});
  });
