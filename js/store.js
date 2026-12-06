import { api } from "./api.js";

const CART_KEY = "king_cart_v1";
const DEFAULT_SYMBOL = "\u20A6";

let settingsPromise = null;
let settingsCache = null;
let mePromise = null;
let meCache = null;

export async function loadSettings() {
  if (settingsCache) return settingsCache;
  if (!settingsPromise) {
    settingsPromise = api
      .get("/api/settings/public")
      .then((data) => {
        settingsCache = data.settings;
        return settingsCache;
      })
      .catch(() => {
        settingsPromise = null;
        throw new Error("Settings unavailable");
      });
  }
  return settingsPromise;
}

export function cachedSettings() {
  return settingsCache;
}

export function currencySymbol() {
  return settingsCache?.general?.currencySymbol || DEFAULT_SYMBOL;
}

export function formatMoney(kobo) {
  const n = Number(kobo || 0);
  return `${currencySymbol()}${n.toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

export function formatDate(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-NG", { year: "numeric", month: "short", day: "numeric" });
}

export function formatDateTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-NG", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// --- Cart ------------------------------------------------------------------

export function lineKey(line) {
  return `${line.productId}::${line.variantId || ""}`;
}

export function readCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((l) => l && l.productId && Number(l.quantity) > 0)
      .map((l) => ({
        productId: l.productId,
        variantId: l.variantId || null,
        quantity: Math.min(10, Math.max(1, Number(l.quantity) || 1)),
        name: l.name || "",
        slug: l.slug || "",
        variantName: l.variantName || null,
        priceKobo: Number(l.priceKobo) || 0,
        imageUrl: l.imageUrl || null,
        sku: l.sku || "",
      }));
  } catch {
    return [];
  }
}

function writeCart(lines) {
  localStorage.setItem(CART_KEY, JSON.stringify(lines));
  window.dispatchEvent(new CustomEvent("king:cart"));
}

export function cartCount() {
  return readCart().reduce((n, l) => n + l.quantity, 0);
}

export function addToCart(product, variant = null, quantity = 1) {
  const lines = readCart();
  const productId = product.id;
  const variantId = variant?.id || null;
  const key = lineKey({ productId, variantId });
  const existing = lines.find((l) => lineKey(l) === key);
  const maxQty = Math.min(10, Number(quantity) || 1);
  if (existing) {
    existing.quantity = Math.min(10, existing.quantity + maxQty);
    existing.priceKobo = variant?.priceKobo ?? product.priceKobo ?? existing.priceKobo;
  } else {
    lines.push({
      productId,
      variantId,
      quantity: maxQty,
      name: product.name,
      slug: product.slug,
      variantName: variant?.name || null,
      priceKobo: variant?.priceKobo ?? product.priceKobo ?? 0,
      imageUrl: variant?.imageUrl || product.images?.[0]?.url || null,
      sku: variant?.sku || product.sku || "",
    });
  }
  writeCart(lines);
  return lines;
}

export function setCartQuantity(key, quantity) {
  const lines = readCart();
  const line = lines.find((l) => lineKey(l) === key);
  if (!line) return lines;
  const qty = Math.max(0, Math.min(10, Number(quantity) || 0));
  if (qty === 0) line.quantity = 0;
  else line.quantity = qty;
  writeCart(lines.filter((l) => l.quantity > 0));
  return readCart();
}

export function removeFromCart(key) {
  writeCart(readCart().filter((l) => lineKey(l) !== key));
}

export function clearCart() {
  writeCart([]);
}

export function cartSubtotal(lines = readCart()) {
  return lines.reduce((sum, l) => sum + (Number(l.priceKobo) || 0) * l.quantity, 0);
}

export function orderItemsPayload(lines = readCart()) {
  return lines.map((l) => ({
    productId: l.productId,
    variantId: l.variantId,
    quantity: l.quantity,
  }));
}

/** Mirror the local cart to the account cart (best effort). */
export async function syncCartToServer() {
  const lines = readCart();
  if (!lines.length) return;
  try {
    await api.put("/api/cart", { items: orderItemsPayload(lines) });
  } catch {
    /* cart still lives locally */
  }
}

/** Pull the account cart once after login if the local cart is empty. */
export async function hydrateCartFromServer() {
  if (readCart().length) return;
  try {
    const data = await api.get("/api/cart");
    if (!data?.items?.length) return;
    const lines = data.items.map((i) => ({
      productId: i.productId,
      variantId: i.variantId,
      quantity: i.quantity,
      name: i.name,
      slug: i.slug,
      variantName: i.variantName,
      priceKobo: i.unitPriceKobo,
      imageUrl: i.imageUrl,
      sku: i.sku,
    }));
    writeCart(lines);
  } catch {
    /* ignore */
  }
}

// --- Auth ------------------------------------------------------------------

export function clearAuthCache() {
  mePromise = null;
  meCache = null;
}

export async function getMe({ force = false } = {}) {
  if (meCache && !force) return meCache;
  if (!mePromise || force) {
    mePromise = api
      .get("/api/account/me")
      .then((data) => {
        meCache = data.user;
        return meCache;
      })
      .catch(() => {
        meCache = null;
        mePromise = null;
        return null;
      });
  }
  return mePromise;
}

export function cachedUser() {
  return meCache;
}

export async function logout() {
  try {
    await api.post("/api/auth/sign-out", {});
  } catch {
    /* ignore */
  }
  clearAuthCache();
  window.location.href = "/";
}

