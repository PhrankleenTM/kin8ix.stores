import { formatMoney, addToCart } from "./store.js";
import { api, ApiError } from "./api.js";

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "html") node.innerHTML = value;
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const qs = (sel, root = document) => root.querySelector(sel);
export const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];

export function param(name) {
  return new URLSearchParams(window.location.search).get(name);
}

export function debounce(fn, wait = 250) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

// --- Icons -----------------------------------------------------------------
const ICON_PATHS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm10 18-5.2-5.2",
  cart: "M3 4h2l2.2 10.4a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.6L21 7H6M9 20.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 8a8 8 0 0 1 16 0",
  heart: "M12 20s-7-4.35-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.65-7 9-7 9Z",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  chevron: "M9 6l6 6-6 6",
  pin: "M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  phone: "M5 4h4l2 5-3 2a12 12 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z",
  mail: "M4 6h16v12H4V6Zm0 0 8 7 8-7",
  truck: "M3 6h11v9H3V6Zm11 3h4l3 3v3h-7V9ZM7 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Zm-2.5 9 2 2 4-4",
  refresh: "M4 12a8 8 0 1 1 2.3 5.7M4 20v-5h5",
  check: "M5 12l4.5 4.5L19 7",
  lock: "M6 10V8a6 6 0 0 1 12 0v2M5 10h14v11H5V10Zm7 4v3",
  headset: "M4 13a8 8 0 0 1 16 0M4 13v4a2 2 0 0 0 2 2h1v-6H6a2 2 0 0 0-2 2Zm16 0v4a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2Z",
};

export function icon(name, cls = "icon") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICON_PATHS[name] || ICON_PATHS.check);
  svg.append(path);
  return svg;
}

// --- Media -----------------------------------------------------------------
export function placeholderImage(label = "") {
  const text = String(label).slice(0, 22).replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#eef1f6"/><circle cx="300" cy="250" r="90" fill="#dbe1ec"/><path d="M190 420c18-70 62-105 110-105s92 35 110 105" fill="#dbe1ec"/><text x="300" y="540" font-family="Arial" font-size="26" fill="#7a8496" text-anchor="middle">${text}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function productImage(product) {
  return product?.images?.[0]?.url || placeholderImage(product?.name || "Kin8ix");
}

export function imgWithFallback(src, alt, label = "") {
  const img = el("img", { src, alt, loading: "lazy", decoding: "async" });
  img.addEventListener(
    "error",
    () => {
      img.src = placeholderImage(label || alt);
    },
    { once: true }
  );
  return img;
}

// --- Toasts ----------------------------------------------------------------
let toastRegion = null;

export function toast(message, type = "info", timeout = 4200) {
  if (!toastRegion) {
    toastRegion = el("div", { class: "toast-region", role: "status", "aria-live": "polite" });
    document.body.append(toastRegion);
  }
  const node = el("div", { class: `toast is-${type}` }, message);
  toastRegion.append(node);
  setTimeout(() => {
    node.style.opacity = "0";
    node.style.transition = "opacity 200ms";
    setTimeout(() => node.remove(), 220);
  }, timeout);
}

// --- Meta ------------------------------------------------------------------
export function setMeta({ title, description, canonical, image }) {
  if (title) document.title = title;
  if (description) {
    let tag = document.querySelector('meta[name="description"]');
    if (!tag) {
      tag = document.createElement("meta");
      tag.name = "description";
      document.head.append(tag);
    }
    tag.content = description;
  }
  if (canonical) {
    let link = document.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.append(link);
    }
    link.href = canonical;
  }
  if (image) {
    const set = (prop, key) => {
      let tag = document.querySelector(`meta[${prop}="${key}"]`);
      if (!tag) {
        tag = document.createElement("meta");
        tag.setAttribute(prop, key);
        document.head.append(tag);
      }
      tag.content = image;
    };
    set("property", "og:image");
    set("name", "twitter:image");
    set("property", "og:title");
    document.querySelector('meta[property="og:title"]').content = title || document.title;
  }
}

// --- Skeletons -------------------------------------------------------------
export function renderSkeletons(container, count = 4) {
  container.replaceChildren(
    ...Array.from({ length: count }, () => el("div", { class: "skeleton skeleton-card" }))
  );
}

export function emptyState({ icon: iconName = "cart", title, text, href, label }) {
  return el(
    "div",
    { class: "empty" },
    el("div", { class: "empty-icon" }, icon(iconName, "icon")),
    el("h3", { text: title }),
    text ? el("p", { text }) : null,
    href ? el("a", { class: "btn btn-dark", href }, label || "Continue shopping") : null
  );
}

// --- Product card -----------------------------------------------------------
export function productCard(product, { wishlist = true } = {}) {
  const price = formatMoney(product.priceKobo);
  const was = product.compareAtPriceKobo ? formatMoney(product.compareAtPriceKobo) : null;
  const off =
    product.compareAtPriceKobo && product.compareAtPriceKobo > product.priceKobo
      ? Math.round((1 - product.priceKobo / product.compareAtPriceKobo) * 100)
      : 0;

  const badges = el("div", { class: "product-card__badges" });
  if (off > 0) badges.append(el("span", { class: "badge badge-danger", text: `-${off}%` }));
  if (product.isNew) badges.append(el("span", { class: "badge badge-gold", text: "New" }));
  if (product.isFlashDeal) badges.append(el("span", { class: "badge badge-dark", text: "Flash" }));
  if (!product.inStock) badges.append(el("span", { class: "badge", text: "Sold out" }));

  const cardImg = productImage(product);
  const media = el(
    "a",
    { class: "product-card__media", href: `/product.html?slug=${encodeURIComponent(product.slug)}`, "aria-label": product.name },
    imgWithFallback(
      typeof cardImg === "string" && cardImg.includes("res.cloudinary.com")
        ? cardImg.replace(/(w_)\d+/, "$1400")
        : cardImg,
      product.name
    ),
    badges
  );

  let wishBtn = null;
  if (wishlist) {
    wishBtn = el("button", {
      class: "product-card__wish",
      type: "button",
      "aria-label": `Save ${product.name} to wishlist`,
      onclick: async (e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          await api.post("/api/wishlist", { productId: product.id });
          wishBtn.classList.add("is-active");
          toast("Saved to wishlist", "success");
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            window.location.href = `/login.html?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
          } else {
            toast(err.message || "Could not save", "error");
          }
        }
      },
    });
    wishBtn.append(icon("heart"));
    media.append(wishBtn);
  }

  const addBtn = el(
    "button",
    {
      class: "btn btn-primary btn-sm",
      type: "button",
      disabled: !product.inStock,
      onclick: () => {
        if (product.variants?.some((v) => v.isActive)) {
          window.location.href = `/product.html?slug=${encodeURIComponent(product.slug)}`;
          return;
        }
        addToCart(product, null, 1);
        toast("Added to cart", "success");
      },
    },
    product.inStock ? (product.variants?.some((v) => v.isActive) ? "Choose options" : "Add to cart") : "Sold out"
  );

  const href = `/product.html?slug=${encodeURIComponent(product.slug)}`;
  const card = el(
    "article",
    { class: "product-card" },
    media,
    el(
      "div",
      { class: "product-card__body" },
      product.brand?.name ? el("span", { class: "product-card__brand", text: product.brand.name }) : null,
      el(
        "a",
        { class: "product-card__name", href: `/product.html?slug=${encodeURIComponent(product.slug)}` },
        product.name
      ),
      el(
        "div",
        { class: "product-card__price" },
        el("span", { class: "now", text: price }),
        was ? el("span", { class: "was", text: was }) : null,
        off > 0 ? el("span", { class: "off", text: `${off}% off` }) : null
      ),
      el("div", { class: "product-card__actions" }, addBtn)
    )
  );

  card.addEventListener("click", (event) => {
    if (event.target.closest("a, button")) return;
    window.location.href = href;
  });
  card.style.cursor = "pointer";

  return card;
}

export function productGrid(products, options) {
  return el(
    "div",
    { class: "product-grid" },
    products.map((p) => productCard(p, options))
  );
}

export function statusBadge(status) {
  const map = {
    pending_payment: "warning",
    paid: "info",
    processing: "info",
    shipped: "gold",
    delivered: "success",
    cancelled: "danger",
    failed: "danger",
    refunded: "danger",
  };
  return el("span", {
    class: `badge badge-${map[status] || ""}`,
    text: String(status || "").replaceAll("_", " "),
  });
}

export function field({ label, name, type = "text", value = "", required, placeholder, autocomplete, hint, min, max, step }) {
  const id = `f_${name}_${Math.random().toString(36).slice(2, 7)}`;
  const input = el("input", {
    class: "input",
    id,
    name,
    type,
    placeholder: placeholder || "",
    autocomplete: autocomplete || "off",
    required: required || false,
    value: value ?? "",
    min,
    max,
    step,
  });
  return el(
    "div",
    { class: "field" },
    el("label", { for: id, text: label }),
    input,
    hint ? el("span", { class: "hint", text: hint }) : null
  );
}

export function selectField({ label, name, options, value, required }) {
  const id = `f_${name}_${Math.random().toString(36).slice(2, 7)}`;
  const select = el("select", { class: "select", id, name, required: required || false });
  for (const opt of options) {
    const o =
      typeof opt === "string"
        ? el("option", { value: opt, text: opt })
        : el("option", { value: opt.value, text: opt.label });
    if (String(value ?? "") === String(o.value)) o.selected = true;
    select.append(o);
  }
  return el("div", { class: "field" }, el("label", { for: id, text: label }), select);
}
