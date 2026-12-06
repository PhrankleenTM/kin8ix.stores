import { api, errorMessage } from "../api.js";
import {
  readCart,
  setCartQuantity,
  removeFromCart,
  formatMoney,
  lineKey,
  getMe,
  orderItemsPayload,
} from "../store.js";
import { initHeader } from "../header.js";
import { initFooter } from "../footer.js";
import { el, qs, icon, toast, emptyState, imgWithFallback, placeholderImage } from "../ui.js";

let lines = [];
let coupon = null;

async function refreshLines() {
  const raw = readCart();
  const enriched = [];
  const fetched = await Promise.all(
    raw.map(async (line) => {
      try {
        const { product } = await api.get(`/api/products/${encodeURIComponent(line.slug)}`);
        return { line, product };
      } catch {
        return { line, product: null };
      }
    })
  );

  for (const { line, product } of fetched) {
    if (!product) {
      enriched.push({ ...line, available: false, reason: "No longer available" });
      continue;
    }
    let variant = null;
    if (line.variantId) {
      variant = (product.variants || []).find((v) => v.id === line.variantId) || null;
      if (!variant) {
        enriched.push({ ...line, available: false, reason: "Option unavailable" });
        continue;
      }
    }
    const priceKobo = variant?.priceKobo ?? product.priceKobo;
    const stock = variant ? variant.stockQuantity : product.stockQuantity;
    const hasVariants = product.variants?.some((v) => v.isActive);
    const available = variant ? variant.stockQuantity > 0 : hasVariants ? false : stock > 0;
    enriched.push({
      ...line,
      name: product.name,
      slug: product.slug,
      variantName: variant?.name || null,
      priceKobo,
      imageUrl: variant?.imageUrl || product.images?.[0]?.url || null,
      maxQty: Math.min(10, Math.max(0, variant ? stock : stock)),
      available,
      reason: available ? "" : "Out of stock",
    });
  }

  // Persist refreshed prices/names (keeps local cart current).
  const fresh = enriched
    .filter((l) => l.available)
    .map(({ product, available, reason, maxQty, ...rest }) => rest);
  if (fresh.length !== raw.length) {
    localStorage.setItem("king_cart_v1", JSON.stringify(fresh));
    window.dispatchEvent(new CustomEvent("king:cart"));
  } else {
    localStorage.setItem("king_cart_v1", JSON.stringify(fresh));
  }
  lines = enriched;
  return enriched;
}

function lineRow(item) {
  const media = el(
    "a",
    { href: `/product.html?slug=${encodeURIComponent(item.slug)}` },
    imgWithFallback(item.imageUrl || placeholderImage(item.name), item.name, item.name)
  );
  const qtyBox = el(
    "div",
    { class: "qty qty-sm" },
    el(
      "button",
      {
        type: "button",
        "aria-label": "Decrease",
        disabled: !item.available || item.quantity <= 1,
        onclick: () => updateQty(item, item.quantity - 1),
      },
      "\u2212"
    ),
    el("span", { text: String(item.quantity) }),
    el(
      "button",
      {
        type: "button",
        "aria-label": "Increase",
        disabled: !item.available || item.quantity >= (item.maxQty || 10),
        onclick: () => updateQty(item, item.quantity + 1),
      },
      "+"
    )
  );

  return el(
    "div",
    { class: `cart-line${item.available ? "" : " is-unavailable"}` },
    media,
    el(
      "div",
      { class: "line-info" },
      el("h4", {}, el("a", { href: `/product.html?slug=${encodeURIComponent(item.slug)}`, text: item.name })),
      item.variantName ? el("span", { class: "variant", text: item.variantName }) : null,
      el("span", { class: "variant", text: formatMoney(item.priceKobo) }),
      item.available ? null : el("span", { class: "cart-warning", text: item.reason })
    ),
    el(
      "div",
      { class: "line-actions" },
      qtyBox,
      el("span", { class: "line-price", text: item.available ? formatMoney(item.priceKobo * item.quantity) : "—" }),
      el(
        "button",
        { class: "link-sm", type: "button", "aria-label": `Remove ${item.name}`, onclick: () => remove(item) },
        "Remove"
      )
    )
  );
}

function updateQty(item, qty) {
  const key = lineKey(item);
  setCartQuantity(key, qty);
  lines = lines
    .map((line) => (lineKey(line) === key ? { ...line, quantity: qty } : line))
    .filter((line) => line.quantity > 0);
  render();
}

function remove(item) {
  removeFromCart(lineKey(item));
  toast("Removed from cart", "info");
  render();
}

function summaryBlock(subtotal) {
  const discount = coupon?.discountKobo || 0;
  const total = Math.max(0, subtotal - discount);
  const hasUnavailable = lines.some((l) => !l.available);
  const count = lines.filter((l) => l.available).reduce((n, l) => n + l.quantity, 0);

  const couponBox = el("div", { class: "summary-coupon" });
  const user = getMe();

  const checkoutBtn = el(
    "a",
    {
      class: `btn btn-dark btn-lg btn-block${hasUnavailable || !count ? " is-disabled" : ""}`,
      href: hasUnavailable || !count ? null : "/checkout.html",
      "aria-disabled": hasUnavailable || !count ? "true" : "false",
    },
    "Proceed to checkout"
  );

  user.then((u) => {
    if (!u) {
      couponBox.append(
        el("p", { class: "muted", style: "font-size:13px;margin:0", text: "Sign in at checkout to apply a coupon code." })
      );
      return;
    }
    const form = el(
      "form",
      { class: "coupon-form" },
      el("input", { class: "input input-sm", name: "code", placeholder: "Coupon code", value: coupon?.code || "" }),
      el("button", { class: "btn btn-outline btn-sm", type: "submit" }, "Apply")
    );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const code = form.code.value.trim().toUpperCase();
      if (!code) return;
      const btn = form.querySelector("button");
      btn.disabled = true;
      try {
        const res = await api.post("/api/coupons/validate", { code, items: orderItemsPayload(readCart()) });
        coupon = res;
        toast(`Coupon ${res.code} applied`, "success");
        render();
      } catch (err) {
        coupon = null;
        toast(errorMessage(err), "error");
      } finally {
        btn.disabled = false;
      }
    });
    if (coupon) {
      form.append(
        el(
          "button",
          {
            class: "link-sm",
            type: "button",
            onclick: () => {
              coupon = null;
              render();
            },
          },
          "Remove coupon"
        )
      );
    }
    couponBox.append(form);
  });

  return el(
    "aside",
    { class: "summary-card" },
    el("h2", { text: "Order summary" }),
    el(
      "div",
      { class: "summary-row" },
      el("span", { text: `Subtotal (${count} item${count === 1 ? "" : "s"})` }),
      el("strong", { text: formatMoney(subtotal) })
    ),
    coupon
      ? el(
          "div",
          { class: "summary-row discount" },
          el("span", { text: `Discount (${coupon.code})` }),
          el("strong", { text: `\u2212${formatMoney(discount)}` })
        )
      : null,
    el(
      "div",
      { class: "summary-row" },
      el("span", { text: "Delivery" }),
      el("span", { class: "muted", text: "Calculated at checkout" })
    ),
    el("div", { class: "summary-row total" }, el("span", { text: "Total" }), el("strong", { text: formatMoney(total) })),
    checkoutBtn,
    el("a", { class: "btn btn-ghost btn-block", href: "/shop.html" }, "Continue shopping"),
    el(
      "ul",
      { class: "summary-perks" },
      el("li", {}, icon("shield"), "Secure Paystack payment"),
      el("li", {}, icon("truck"), "Nationwide delivery"),
      el("li", {}, icon("refresh"), "48-hour returns on damaged items")
    )
  );
}

function pageHead(text) {
  return el(
    "div",
    { class: "page-head" },
    el("h1", { text: "Your Cart" }),
    el("p", { text })
  );
}

function render() {
  const root = qs("[data-cart-root]");
  if (!lines.length) {
    root.replaceChildren(
      pageHead("Your cart is empty."),
      emptyState({
        title: "Your cart is empty",
        text: "Browse the store and add something you love.",
        href: "/shop.html",
        label: "Start shopping",
      })
    );
    return;
  }

  const subtotal = lines.filter((l) => l.available).reduce((n, l) => n + l.priceKobo * l.quantity, 0);
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  root.replaceChildren(
    el(
      "div",
      { class: "cart-layout" },
      el(
        "div",
        {},
        pageHead(`${count} item${count === 1 ? "" : "s"} in your cart.`),
        el("div", { class: "cart-lines" }, lines.map(lineRow))
      ),
      summaryBlock(subtotal)
    )
  );
}

async function main() {
  initHeader();
  initFooter();
  await refreshLines();
  render();
  window.addEventListener("king:cart", () => {
    if (!document.querySelector("[data-cart-root] .cart-layout")) refreshLines().then(render);
  });
}

main();
