import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "dist");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const entries = [
  "admin",
  "css",
  "fonts",
  "images",
  "js",
  "favicon.ico",
  "favicon.svg",
  "robots.txt",
  "site.webmanifest",
  "sitemap.xml",
];

for (const name of ["index.html", ...entries]) {
  const from = path.join(root, name);
  if (!existsSync(from)) continue;
  const to = path.join(out, name);
  cpSync(from, to, { recursive: true });
}

for (const file of ["404.html", "account.html", "cart.html", "checkout.html", "contact.html", "forgot-password.html", "login.html", "order-success.html", "page.html", "product.html", "register.html", "reset-password.html", "shop.html", "track-order.html", "verify-email.html"]) {
  cpSync(path.join(root, file), path.join(out, file));
}

console.log("Static site prepared in dist/");
