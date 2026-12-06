import { api, ApiError, errorMessage } from "../api.js";
import { loadSettings, formatMoney, addToCart } from "../store.js";
import { initHeader } from "../header.js";
import { initFooter } from "../footer.js";
import {
  el,
  qs,
  icon,
  toast,
  setMeta,
  param,
  productGrid,
  imgWithFallback,
  placeholderImage,
} from "../ui.js";

function loginFor(action) {
  const next = window.location.pathname + window.location.search;
  window.location.href = `/login.html?next=${encodeURIComponent(next)}&intent=${action}`;
}

let product = null;
let selectedVariant = null;
let quantity = 1;

function currentPrice() {
  return selectedVariant?.priceKobo ?? product.priceKobo;
}

function currentStock() {
  if (selectedVariant) return selectedVariant.stockQuantity;
  if (product.variants?.some((v) => v.isActive)) {
    return product.variants.filter((v) => v.isActive).reduce((n, v) => n + v.stockQuantity, 0);
  }
  return product.stockQuantity;
}

function gallery() {
  const images = product.images?.length
    ? product.images
    : [{ url: placeholderImage(product.name), altText: product.name }];
  const main = imgWithFallback(images[0].url, images[0].altText || product.name, product.name);
  main.className = "pdp-main-image";
  if (selectedVariant?.imageUrl) main.src = selectedVariant.imageUrl;

  const thumbs = el("div", { class: "pdp-thumbs" });
  images.forEach((img, idx) => {
    const btn = el("button", {
      class: `pdp-thumb${idx === 0 ? " is-active" : ""}`,
      type: "button",
      "aria-label": `View image ${idx + 1}`,
      onclick: () => {
        main.src = img.url;
        for (const t of thumbs.children) t.classList.remove("is-active");
        btn.classList.add("is-active");
      },
    });
    btn.append(imgWithFallback(img.url, img.altText || product.name, product.name));
    thumbs.append(btn);
  });

  return el("div", { class: "pdp-gallery" }, el("div", { class: "pdp-main" }, main), thumbs.children.length > 1 ? thumbs : null);
}

function variantPicker(onChange) {
  const active = (product.variants || []).filter((v) => v.isActive);
  if (!active.length) return null;
  const wrap = el("div", { class: "pdp-variants" });
  wrap.append(el("span", { class: "pdp-label", text: "Choose an option" }));
  const options = el("div", { class: "variant-options" });
  active.forEach((v, idx) => {
    const btn = el(
      "button",
      {
        class: `variant-option${idx === 0 ? " is-active" : ""}${v.stockQuantity <= 0 ? " is-disabled" : ""}`,
        type: "button",
        disabled: v.stockQuantity <= 0,
      },
      el("span", { text: v.name }),
      el("small", { text: formatMoney(v.priceKobo ?? product.priceKobo) })
    );
    btn.addEventListener("click", () => {
      selectedVariant = v;
      quantity = 1;
      for (const o of options.children) o.classList.remove("is-active");
      btn.classList.add("is-active");
      onChange();
    });
    options.append(btn);
  });
  wrap.append(options);
  return wrap;
}

function renderProduct() {
  const root = qs("[data-pdp]");
  const off =
    product.compareAtPriceKobo && product.compareAtPriceKobo > product.priceKobo
      ? Math.round((1 - product.priceKobo / product.compareAtPriceKobo) * 100)
      : 0;

  const price = el("div", { class: "pdp-price" });
  const refreshPrice = () => {
    price.replaceChildren(
      ...[
        el("span", { class: "now", text: formatMoney(currentPrice()) }),
        product.compareAtPriceKobo && !selectedVariant
          ? el("span", { class: "was", text: formatMoney(product.compareAtPriceKobo) })
          : null,
        off > 0 && !selectedVariant ? el("span", { class: "off", text: `Save ${off}%` }) : null,
      ].filter(Boolean)
    );
  };
  refreshPrice();

  const stockLine = el("div", { class: "pdp-stock" });
  const refreshStock = () => {
    const stock = currentStock();
    stockLine.replaceChildren(
      stock > 0
        ? el("span", { class: `stock ${stock <= 5 ? "low" : "in"}`, text: stock <= 5 ? `Only ${stock} left in stock` : "In stock" })
        : el("span", { class: "stock out", text: "Out of stock" })
    );
  };
  refreshStock();

  const qtyValue = el("span", { text: "1" });
  const changeQty = (delta) => {
    quantity = Math.max(1, Math.min(99, quantity + delta));
    qtyValue.textContent = String(quantity);
  };

  const refreshAll = () => {
    refreshPrice();
    refreshStock();
    qtyValue.textContent = String(quantity);
    const main = qs(".pdp-main-image");
    if (main && selectedVariant?.imageUrl) main.src = selectedVariant.imageUrl;
  };

  const addBtn = el("button", { class: "btn btn-primary btn-lg", type: "button" }, icon("cart"), "Add to cart");
  const buyBtn = el("button", { class: "btn btn-gold btn-lg", type: "button" }, "Buy now");

  const doAdd = () => {
    if (currentStock() <= 0) return;
    addToCart(product, selectedVariant, quantity);
    toast("Added to cart", "success");
  };

  addBtn.addEventListener("click", doAdd);
  buyBtn.addEventListener("click", () => {
    if (currentStock() <= 0) return;
    addToCart(product, selectedVariant, quantity);
    window.location.href = "/checkout.html";
  });

  const wishBtn = el(
    "button",
    { class: "btn btn-outline btn-lg btn-icon", type: "button", "aria-label": "Save to wishlist" },
    icon("heart")
  );
  wishBtn.addEventListener("click", async () => {
    try {
      await api.post("/api/wishlist", { productId: product.id });
      wishBtn.classList.add("is-active");
      toast("Saved to wishlist", "success");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) loginFor("wishlist");
      else toast(errorMessage(err), "error");
    }
  });

  const accordions = el("div", { class: "pdp-accordion" });
  const section = (title, contentNode, open = false) => {
    const item = el("details");
    if (open) item.open = true;
    item.append(el("summary", { text: title }), el("div", { class: "acc-body" }, contentNode));
    return item;
  };
  if (product.description) {
    const rich = el("div", { class: "rich-text" });
    rich.innerHTML = product.description;
    accordions.append(section("Description", rich, true));
  }
  if (product.specs?.length) {
    const table = el("table", { class: "spec-table" });
    for (const spec of product.specs) {
      table.append(el("tr", {}, el("th", { text: spec.key }), el("td", { text: spec.value })));
    }
    accordions.append(section("Specifications", table));
  }
  accordions.append(
    section(
      "Delivery & returns",
      el(
        "div",
        { class: "rich-text" },
        el("p", { text: "We deliver nationwide. Delivery fees are shown at checkout. Items can be returned within 48 hours if damaged or incorrect." }),
        el("p", {}, el("a", { href: "/page.html?slug=shipping-delivery" }, "Read shipping details"))
      )
    )
  );

  root.replaceChildren(
    el(
      "div",
      { class: "pdp" },
      gallery(),
      el(
        "div",
        { class: "pdp-info" },
        product.brand?.name
          ? el("a", { class: "pdp-brand", href: `/shop.html?brand=${encodeURIComponent(product.brand.slug)}`, text: product.brand.name })
          : null,
        el("h1", { text: product.name }),
        el(
          "div",
          { class: "pdp-meta" },
          el("span", { class: product.sku ? "" : "muted", text: product.sku ? `SKU: ${product.sku}` : "" }),
          el("span", { class: "badge badge-success", text: "Authentic" })
        ),
        price,
        product.shortDescription ? el("p", { class: "pdp-short", text: product.shortDescription }) : null,
        stockLine,
        variantPicker(refreshAll),
        el(
          "div",
          { class: "pdp-buy" },
          el(
            "div",
            { class: "qty" },
            el("button", { type: "button", "aria-label": "Decrease quantity", onclick: () => changeQty(-1) }, "−"),
            qtyValue,
            el("button", { type: "button", "aria-label": "Increase quantity", onclick: () => changeQty(1) }, "+")
          ),
          addBtn,
          buyBtn
        ),
        el("div", { class: "pdp-secondary" }, wishBtn, el("span", { class: "muted", text: "Secure payment · Fast delivery" })),
        accordions
      )
    )
  );

  document.title = `${product.metaTitle || product.name} — Kin8ix E-Commerce`;
  setMeta({
    title: document.title,
    description: product.metaDescription || product.shortDescription || `Buy ${product.name} at Kin8ix E-Commerce.`,
    canonical: `${window.location.origin}/product.html?slug=${encodeURIComponent(product.slug)}`,
    image: product.images?.[0]?.url,
  });

  // Breadcrumb
  const bc = qs("[data-breadcrumb]");
  if (product.category) {
    bc.append(
      el("span", { text: "/" }),
      el("a", { href: `/shop.html?category=${encodeURIComponent(product.category.slug)}`, text: product.category.name }),
      el("span", { text: "/" }),
      el("span", { text: product.name })
    );
  } else {
    bc.append(el("span", { text: "/" }), el("span", { text: product.name }));
  }
}

async function loadRelated() {
  try {
    const data = await api.get(`/api/products/${encodeURIComponent(product.slug)}/related`);
    if (!data.products?.length) return;
    qs("[data-related-section]").hidden = false;
    qs("[data-related]").append(
      ...productGrid(data.products.filter((p) => p.id !== product.id)).children
    );
  } catch {
    /* optional */
  }
}

async function main() {
  initHeader();
  initFooter();
  loadSettings().catch(() => {});
  const slug = param("slug");
  if (!slug) {
    qs("[data-pdp]").replaceChildren(el("p", { class: "muted", text: "Product not found." }));
    return;
  }
  try {
    const data = await api.get(`/api/products/${encodeURIComponent(slug)}`);
    product = data.product;
  } catch (err) {
    qs("[data-pdp]").replaceChildren(
      el(
        "div",
        { class: "empty" },
        el("h3", { text: err.status === 404 ? "Product not found" : "Could not load product" }),
        el("p", { text: "It may have been removed or is no longer available." }),
        el("a", { class: "btn btn-dark", href: "/shop.html" }, "Back to shop")
      )
    );
    return;
  }
  const activeVariants = product.variants?.filter((v) => v.isActive) || [];
  if (activeVariants.length) selectedVariant = activeVariants.find((v) => v.stockQuantity > 0) || activeVariants[0];
  renderProduct();
  loadRelated();
}

main();
