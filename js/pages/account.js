import { api, errorMessage } from "../api.js";
import {
  formatMoney,
  formatDate,
  formatDateTime,
  getMe,
  clearAuthCache,
  logout,
  addToCart,
  loadSettings,
} from "../store.js";
import { initHeader } from "../header.js";
import { initFooter } from "../footer.js";
import { el, qs, qsa, icon, toast, emptyState, statusBadge, productImage } from "../ui.js";
import { uploadFile } from "../uploads.js";

const TABS = [
  { key: "profile", label: "Profile", icon: "user" },
  { key: "orders", label: "Orders", icon: "truck" },
  { key: "wishlist", label: "Wishlist", icon: "heart" },
  { key: "addresses", label: "Addresses", icon: "pin" },
  { key: "security", label: "Security", icon: "lock" },
];

const state = {
  user: null,
  tab: (location.hash || "#profile").slice(1),
  orders: [],
  ordersPage: 1,
  ordersTotal: 0,
  wishlist: [],
  addresses: [],
  zones: [],
  editingAddress: null,
};

if (!TABS.some((t) => t.key === state.tab)) state.tab = "profile";

async function loadTabData(tab) {
  if (tab === "orders") await loadOrders();
  if (tab === "wishlist") await loadWishlist();
  if (tab === "addresses") await loadAddresses();
}

async function setTab(tab, { syncHash = true } = {}) {
  state.tab = tab;
  if (syncHash && location.hash !== `#${tab}`) history.replaceState(null, "", `#${tab}`);
  try {
    await loadTabData(tab);
  } catch (err) {
    toast(errorMessage(err), "error");
  }
  render();
}

window.addEventListener("hashchange", () => {
  const tab = (location.hash || "#profile").slice(1);
  if (tab !== state.tab && TABS.some((t) => t.key === tab)) setTab(tab, { syncHash: false });
});

/* ------------------------------ Profile ----------------------------------- */
function profilePanel() {
  const form = el("form", { class: "stack" });
  const avatar = el("img", {
    src: state.user.avatarUrl || "",
    alt: "",
    style: "width:72px;height:72px;border-radius:50%;object-fit:cover;border:1px solid var(--line);background:var(--surface-2)",
    onerror: (e) => (e.target.style.visibility = "hidden"),
  });
  const file = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp", style: "display:none" });
  file.addEventListener("change", async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      toast("Uploading…", "info");
      const uploaded = await uploadFile(f, "avatars");
      const updated = await api.patch("/api/account/profile", { avatarUrl: uploaded.url });
      state.user = updated.user;
      clearAuthCache();
      toast("Avatar updated", "success");
      render();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  });

  form.append(
    el(
      "div",
      { style: "display:flex;align-items:center;gap:16px" },
      avatar,
      el("div", {}, el("button", { class: "btn btn-outline btn-sm", type: "button", onclick: () => file.click() }, "Change photo"), file)
    ),
    el(
      "div",
      { class: "field" },
      el("label", { for: "p_name", text: "Full name" }),
      el("input", { class: "input", id: "p_name", name: "fullName", value: state.user.name || "", required: "" })
    ),
    el(
      "div",
      { class: "field" },
      el("label", { for: "p_phone", text: "Phone" }),
      el("input", { class: "input", id: "p_phone", name: "phone", type: "tel", value: state.user.phone || "" })
    ),
    el("div", { class: "field" }, el("label", { text: "Email" }), el("input", { class: "input", value: state.user.email, disabled: "" })),
    el("button", { class: "btn btn-dark", type: "submit", style: "align-self:flex-start" }, "Save changes")
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const data = await api.patch("/api/account/profile", {
        fullName: form.fullName.value.trim(),
        phone: form.phone.value.trim(),
      });
      state.user = data.user;
      clearAuthCache();
      toast("Profile saved", "success");
      initHeader();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  });

  const items = [form];
  if (!state.user.emailVerified) {
    items.unshift(
      el(
        "div",
        { class: "alert alert-info" },
        el("strong", { text: "Your email is not verified. " }),
        "Check your inbox or ",
        el("a", { class: "link-plain", href: "/verify-email.html" }, "resend the link"),
        "."
      )
    );
  }
  return el("div", { class: "account-panel" }, el("h2", { style: "font-size:18px;margin-bottom:16px", text: "Profile" }), ...items);
}

/* ------------------------------ Orders ------------------------------------ */
async function openOrder(orderNumber) {
  try {
    const { order } = await api.get(`/api/orders/${encodeURIComponent(orderNumber)}`);
    const mount = qs("[data-order-detail]");
    mount.replaceChildren(
      el(
        "div",
        { class: "order-card" },
        el(
          "div",
          { class: "order-card-head" },
          el("strong", { text: order.order_number }),
          statusBadge(order.status)
        ),
        el("div", { class: "summary-row" }, el("span", { text: "Placed" }), el("span", { text: formatDateTime(order.created_at) })),
        el("div", { class: "summary-row" }, el("span", { text: "Payment" }), el("span", { text: `${order.payment_method} · ${order.payment_status}` })),
        el(
          "div",
          { class: "summary-row" },
          el("span", { text: "Delivery" }),
          el("span", { text: order.delivery_method === "pickup" ? "Store pickup" : `${order.shipping_city}, ${order.shipping_state}` })
        ),
        el("h3", { style: "font-size:14px;margin-top:12px", text: "Items" }),
        el(
          "div",
          { class: "order-items" },
          order.items.map((i) =>
            el("div", { class: "summary-row", style: "padding:2px 0" }, el("span", { text: `${i.product_name}${i.variant_name ? ` (${i.variant_name})` : ""} × ${i.quantity}` }), el("span", { text: formatMoney(i.line_total_kobo) }))
          )
        ),
        el("div", { class: "summary-row" }, el("span", { text: "Subtotal" }), el("span", { text: formatMoney(order.subtotal_kobo) })),
        order.discount_kobo ? el("div", { class: "summary-row" }, el("span", { text: "Discount" }), el("span", { text: `−${formatMoney(order.discount_kobo)}` })) : null,
        el("div", { class: "summary-row" }, el("span", { text: "Delivery" }), el("span", { text: formatMoney(order.shipping_kobo) })),
        el("div", { class: "summary-row total" }, el("span", { text: "Total" }), el("span", { text: formatMoney(order.total_kobo) })),
        el("h3", { style: "font-size:14px;margin-top:16px", text: "Progress" }),
        el("ul", { class: "timeline" }, order.history.map((h) => el("li", {}, el("div", { class: "t-title", text: String(h.status).replaceAll("_", " ") }), el("div", { class: "t-note", text: [h.note, formatDateTime(h.created_at)].filter(Boolean).join(" · ") })))),
        el("div", { class: "order-actions", style: "margin-top:16px" }, el("a", { class: "btn btn-outline btn-sm", href: `/track-order.html?order=${encodeURIComponent(order.order_number)}` }, "Track"))
      )
    );
    qs("[data-order-detail]").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    toast(errorMessage(err), "error");
  }
}

async function payOrder(orderNumber) {
  try {
    const pay = await api.post(`/api/orders/${encodeURIComponent(orderNumber)}/pay`, {});
    window.location.href = pay.authorizationUrl;
  } catch (err) {
    toast(errorMessage(err), "error");
  }
}

async function cancelOrder(orderNumber) {
  if (!confirm("Cancel this order?")) return;
  try {
    await api.post(`/api/orders/${encodeURIComponent(orderNumber)}/cancel`, {});
    toast("Order cancelled", "success");
    await loadOrders();
    render();
  } catch (err) {
    toast(errorMessage(err), "error");
  }
}

async function loadOrders() {
  const data = await api.get(`/api/orders?page=${state.ordersPage}&limit=10`);
  state.orders = data.orders;
  state.ordersTotal = data.total;
}

function ordersPanel() {
  const wrap = el("div", { class: "account-panel" }, el("h2", { style: "font-size:18px;margin-bottom:16px", text: "Orders" }));
  if (!state.orders.length) {
    wrap.append(emptyState({ icon: "truck", title: "No orders yet", text: "Your orders will appear here.", href: "/shop.html", label: "Start shopping" }));
    return wrap;
  }
  for (const o of state.orders) {
    const canPay = o.payment_method === "paystack" && o.payment_status !== "paid" && !["cancelled", "refunded"].includes(o.status);
    const canCancel = ["pending_payment", "paid", "processing"].includes(o.status);
    wrap.append(
      el(
        "div",
        { class: "order-card" },
        el(
          "div",
          { class: "order-card-head" },
          el(
            "div",
            {},
            el("strong", { text: o.order_number }),
            el("div", { class: "muted", style: "font-size:12px", text: `${formatDate(o.created_at)} · ${o.items?.length || 0} item(s)` })
          ),
          el("div", { style: "display:flex;gap:8px;align-items:center" }, statusBadge(o.status))
        ),
        el("div", { class: "order-items" }, (o.items || []).map((i) => el("span", { text: `${i.name}${i.variantName ? ` (${i.variantName})` : ""} × ${i.quantity}` }))),
        el("div", { class: "summary-row", style: "padding:0" }, el("span", { text: "Total" }), el("strong", { text: formatMoney(o.total_kobo) })),
        el(
          "div",
          { class: "order-actions", style: "margin-top:12px" },
          el("button", { class: "btn btn-outline btn-sm", type: "button", onclick: () => openOrder(o.order_number) }, "View details"),
          canPay ? el("button", { class: "btn btn-primary btn-sm", type: "button", onclick: () => payOrder(o.order_number) }, "Pay now") : null,
          canCancel ? el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => cancelOrder(o.order_number) }, "Cancel") : null
        )
      )
    );
  }
  if (state.ordersTotal > 10) {
    const pages = Math.ceil(state.ordersTotal / 10);
    wrap.append(
      el(
        "div",
        { class: "pagination", style: "margin-top:16px" },
        el("button", { class: "btn btn-ghost btn-sm", type: "button", disabled: state.ordersPage <= 1, onclick: () => { state.ordersPage -= 1; loadOrders().then(render); } }, "Previous"),
        el("span", { class: "muted", text: `Page ${state.ordersPage} of ${pages}` }),
        el("button", { class: "btn btn-ghost btn-sm", type: "button", disabled: state.ordersPage >= pages, onclick: () => { state.ordersPage += 1; loadOrders().then(render); } }, "Next")
      )
    );
  }
  return wrap;
}

/* ----------------------------- Wishlist ----------------------------------- */
async function loadWishlist() {
  const data = await api.get("/api/wishlist");
  state.wishlist = data.items || [];
}

function wishlistPanel() {
  const wrap = el("div", { class: "account-panel" }, el("h2", { style: "font-size:18px;margin-bottom:16px", text: "Wishlist" }));
  if (!state.wishlist.length) {
    wrap.append(emptyState({ icon: "heart", title: "Your wishlist is empty", text: "Tap the heart on any product to save it here.", href: "/shop.html", label: "Browse products" }));
    return wrap;
  }
  wrap.append(
    el(
      "div",
      { class: "wish-grid" },
      state.wishlist.map((p) =>
        el(
          "div",
          { class: "wish-item" },
          el("a", { href: `/product.html?slug=${encodeURIComponent(p.slug)}` }, el("img", { src: p.imageUrl || productImage(p.name), alt: p.name, loading: "lazy" })),
          el("a", { class: "wish-name", href: `/product.html?slug=${encodeURIComponent(p.slug)}`, text: p.name }),
          el("div", { class: "wish-price", text: formatMoney(p.priceKobo) }),
          el(
            "div",
            { class: "order-actions" },
            el("button", { class: "btn btn-primary btn-sm", type: "button", disabled: !p.inStock, onclick: () => { addToCart({ productId: p.id, slug: p.slug, name: p.name, priceKobo: p.priceKobo, imageUrl: p.imageUrl, quantity: 1 }); toast("Added to cart", "success"); } }, p.inStock ? "Add to cart" : "Sold out"),
            el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => removeWish(p.id) }, "Remove")
          )
        )
      )
    )
  );
  return wrap;
}

async function removeWish(productId) {
  try {
    await api.del(`/api/wishlist/${encodeURIComponent(productId)}`);
    await loadWishlist();
    render();
  } catch (err) {
    toast(errorMessage(err), "error");
  }
}

/* ----------------------------- Addresses ---------------------------------- */
async function loadAddresses() {
  const [a, z] = await Promise.all([api.get("/api/addresses"), api.get("/api/delivery-zones")]);
  state.addresses = a.addresses || [];
  state.zones = z.zones || [];
}

function addressForm(addr = {}) {
  const form = el("form", { class: "stack-sm", style: "margin-top:12px" });
  const field = (name, label, value = "", extra = {}) =>
    el("div", { class: "field" }, el("label", { for: `a_${name}`, text: label }), el("input", { class: "input", id: `a_${name}`, name, value, ...extra }));
  const stateSelect = el("select", { class: "select", name: "state", id: "a_state", required: "" });
  stateSelect.append(el("option", { value: "", text: "Select state" }));
  [...new Set(state.zones.map((z) => z.state))].sort().forEach((s) => stateSelect.append(el("option", { value: s, text: s, selected: addr.state === s })));
  form.append(
    el("div", { class: "field-row" }, field("fullName", "Full name", addr.fullName || "", { required: "" }), field("phone", "Phone", addr.phone || "", { required: "", type: "tel" })),
    el("div", { class: "field-row" }, el("div", { class: "field" }, el("label", { for: "a_state", text: "State" }), stateSelect), field("city", "City", addr.city || "", { required: "" })),
    field("street", "Street address", addr.street || "", { required: "" }),
    field("landmark", "Landmark (optional)", addr.landmark || ""),
    el("label", { class: "checkbox" }, el("input", { type: "checkbox", name: "isDefault", checked: !!addr.isDefault }), "Set as default address"),
    el(
      "div",
      { class: "order-actions" },
      el("button", { class: "btn btn-dark btn-sm", type: "submit" }, addr.id ? "Save address" : "Add address"),
      el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => { state.editingAddress = null; render(); } }, "Cancel")
    )
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = {
      fullName: fd.get("fullName").trim(),
      phone: fd.get("phone").trim(),
      state: fd.get("state"),
      city: fd.get("city").trim(),
      street: fd.get("street").trim(),
      landmark: (fd.get("landmark") || "").trim(),
      isDefault: fd.get("isDefault") === "on",
    };
    try {
      if (addr.id) await api.patch(`/api/addresses/${encodeURIComponent(addr.id)}`, payload);
      else await api.post("/api/addresses", payload);
      state.editingAddress = null;
      await loadAddresses();
      toast("Address saved", "success");
      render();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  });
  return form;
}

function addressesPanel() {
  const wrap = el(
    "div",
    { class: "account-panel" },
    el(
      "div",
      { style: "display:flex;justify-content:space-between;align-items:center;margin-bottom:16px" },
      el("h2", { style: "font-size:18px", text: "Addresses" }),
      el("button", { class: "btn btn-outline btn-sm", type: "button", onclick: () => { state.editingAddress = "new"; render(); } }, "Add address")
    )
  );
  if (!state.addresses.length && state.editingAddress !== "new") {
    wrap.append(el("p", { class: "muted", text: "No saved addresses yet." }));
  }
  for (const a of state.addresses) {
    if (state.editingAddress === a.id) {
      wrap.append(addressForm(a));
      continue;
    }
    wrap.append(
      el(
        "div",
        { class: `address-card${a.isDefault ? " is-default" : ""}`, style: "margin-bottom:10px" },
        el("strong", { text: `${a.fullName} · ${a.phone}` }),
        el("div", { class: "muted", style: "font-size:13px;margin:4px 0", text: `${a.street}${a.landmark ? `, ${a.landmark}` : ""}, ${a.city}, ${a.state}` }),
        a.isDefault ? el("span", { class: "badge badge-gold", text: "Default" }) : null,
        el(
          "div",
          { class: "order-actions", style: "margin-top:10px" },
          el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => { state.editingAddress = a.id; render(); } }, "Edit"),
          !a.isDefault ? el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => setDefault(a.id) }, "Set default") : null,
          el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => deleteAddress(a.id) }, "Delete")
        )
      )
    );
  }
  if (state.editingAddress === "new") wrap.append(addressForm());
  return wrap;
}

async function setDefault(id) {
  try {
    await api.patch(`/api/addresses/${encodeURIComponent(id)}`, { isDefault: true });
    await loadAddresses();
    render();
  } catch (err) {
    toast(errorMessage(err), "error");
  }
}

async function deleteAddress(id) {
  if (!confirm("Delete this address?")) return;
  try {
    await api.del(`/api/addresses/${encodeURIComponent(id)}`);
    await loadAddresses();
    render();
  } catch (err) {
    toast(errorMessage(err), "error");
  }
}

/* ----------------------------- Security ----------------------------------- */
function securityPanel() {
  const panel = el("div", { class: "account-panel" }, el("h2", { style: "font-size:18px;margin-bottom:16px", text: "Security" }));
  const pwForm = el("form", { class: "stack" });
  pwForm.append(
    el("div", { class: "field" }, el("label", { for: "cur_pw", text: "Current password" }), el("input", { class: "input", id: "cur_pw", name: "current", type: "password", required: "", autocomplete: "current-password" })),
    el("div", { class: "field" }, el("label", { for: "new_pw", text: "New password" }), el("input", { class: "input", id: "new_pw", name: "next", type: "password", required: "", minlength: "8", autocomplete: "new-password" })),
    el("button", { class: "btn btn-dark", type: "submit", style: "align-self:flex-start" }, "Change password")
  );
  pwForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api.post("/api/auth/change-password", { currentPassword: pwForm.current.value, newPassword: pwForm.next.value, revokeOtherSessions: true });
      pwForm.reset();
      toast("Password changed", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  });
  panel.append(pwForm);

  const danger = el(
    "div",
    { style: "margin-top:24px;padding-top:20px;border-top:1px solid var(--line)" },
    el("h3", { style: "font-size:15px", text: "Danger zone" }),
    el("p", { class: "muted", style: "font-size:13px;margin:6px 0 10px", text: "Request deletion of your account and personal data. Orders required for legal records may be retained." }),
    el(
      "button",
      { class: "btn btn-danger btn-sm", type: "button", onclick: requestDeletion },
      "Request account deletion"
    )
  );
  panel.append(danger);
  return panel;
}

async function requestDeletion() {
  if (!confirm("Submit an account deletion request?")) return;
  try {
    const note = prompt("Optional: tell us why (press Cancel to skip)", "") || "";
    await api.post("/api/account/deletion-request", { note });
    toast("Deletion request received", "success");
  } catch (err) {
    toast(errorMessage(err), "error");
  }
}

/* ------------------------------- Render ----------------------------------- */
function render() {
  const root = qs("[data-account]");
  const nav = el(
    "nav",
    { class: "account-nav" },
    ...TABS.map((t) =>
      el(
        "button",
        {
          type: "button",
          class: t.key === state.tab ? "is-active" : "",
          onclick: () => setTab(t.key),
        },
        icon(t.icon, "icon"),
        t.label
      )
    ),
    el(
      "button",
      { type: "button", class: "is-danger", onclick: async () => { await logout(); window.location.href = "/"; } },
      icon("close", "icon"),
      "Sign out"
    )
  );

  let body;
  switch (state.tab) {
    case "orders":
      body = ordersPanel();
      break;
    case "wishlist":
      body = wishlistPanel();
      break;
    case "addresses":
      body = addressesPanel();
      break;
    case "security":
      body = securityPanel();
      break;
    default:
      body = profilePanel();
  }

  const mainCol = el("div", { class: "account-main" }, body, el("div", { "data-order-detail": "", style: "margin-top:16px" }));
  root.replaceChildren(el("div", { class: "account-layout" }, nav, mainCol));
}

async function main() {
  initHeader();
  initFooter();
  const user = await getMe({ force: true });
  if (!user) {
    window.location.href = `/login.html?next=${encodeURIComponent("/account.html")}`;
    return;
  }
  state.user = user;
  loadSettings().catch(() => null);

  try {
    await loadTabData(state.tab);
  } catch (err) {
    toast(errorMessage(err), "error");
  }
  render();
}

main();

