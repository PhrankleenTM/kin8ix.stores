import { api, ApiError, errorMessage } from "../api.js";
import {
  readCart,
  formatMoney,
  orderItemsPayload,
  clearCart,
  getMe,
  syncCartToServer,
  loadSettings,
} from "../store.js";
import { initHeader } from "../header.js";
import { initFooter } from "../footer.js";
import { el, qs, toast, emptyState } from "../ui.js";

const state = {
  user: null,
  settings: null,
  addresses: [],
  zones: [],
  lines: [],
  deliveryMethod: "delivery",
  paymentMethod: "paystack",
  addressId: null,
  coupon: null,
  addingAddress: false,
  submitting: false,
};

function subtotal() {
  return state.lines.reduce((n, l) => n + l.priceKobo * l.quantity, 0);
}

function selectedZone() {
  const addr = state.addresses.find((a) => a.id === state.addressId);
  if (!addr) return null;
  return state.zones.find((z) => z.state.toLowerCase() === addr.state.toLowerCase()) || null;
}

function deliveryFee() {
  if (state.deliveryMethod === "pickup") return 0;
  return selectedZone()?.feeKobo || 0;
}

function discount() {
  return state.coupon?.discountKobo || 0;
}

function total() {
  return Math.max(0, subtotal() - discount()) + deliveryFee();
}

function codAvailable() {
  if (state.settings?.payments?.enableCod === false) return false;
  if (state.deliveryMethod === "pickup") return true;
  const zone = selectedZone();
  if (!zone) return true;
  return zone.codAllowed !== false;
}

async function refreshLines() {
  const raw = readCart();
  const results = await Promise.all(
    raw.map(async (line) => {
      try {
        const { product } = await api.get(`/api/products/${encodeURIComponent(line.slug)}`);
        const variant = line.variantId ? (product.variants || []).find((v) => v.id === line.variantId) : null;
        if (line.variantId && !variant) return null;
        return {
          ...line,
          name: product.name,
          priceKobo: variant?.priceKobo ?? product.priceKobo,
          imageUrl: line.imageUrl || product.images?.[0]?.url,
        };
      } catch {
        return null;
      }
    })
  );
  state.lines = results.filter(Boolean);
}

function addressOption(addr) {
  const label = el("label", { class: "option-card" });
  const input = el("input", { type: "radio", name: "address", value: addr.id });
  input.checked = addr.id === state.addressId;
  input.addEventListener("change", () => {
    state.addressId = addr.id;
    if (!codAvailable() && state.paymentMethod === "cod") state.paymentMethod = "paystack";
    render();
  });
  label.append(
    input,
    el(
      "div",
      { class: "option-body" },
      el("strong", { text: `${addr.fullName} · ${addr.phone}` }),
      el("span", { text: `${addr.street}${addr.landmark ? `, ${addr.landmark}` : ""}, ${addr.city}, ${addr.state}` }),
      addr.isDefault ? el("span", { class: "badge badge-gold", style: "margin-top:6px", text: "Default" }) : null
    )
  );
  return label;
}

function addressForm() {
  const form = el("form", { class: "stack-sm", style: "margin-top:12px" });
  const row = (a, b) => el("div", { class: "field-row" }, a, b);
  const mk = (name, label, value = "", extra = {}) => {
    const id = `addr_${name}`;
    return el(
      "div",
      { class: "field" },
      el("label", { for: id, text: label }),
      el("input", { class: "input", id, name, value, ...extra })
    );
  };
  const stateSelect = el("select", { class: "select", id: "addr_state", name: "state", required: "" });
  stateSelect.append(el("option", { value: "", text: "Select state" }));
  [...new Set(state.zones.map((z) => z.state))].sort().forEach((s) => stateSelect.append(el("option", { value: s, text: s })));

  form.append(
    row(mk("fullName", "Full name", state.user.name || "", { required: "", autocomplete: "name" }), mk("phone", "Phone", state.user.phone || "", { required: "", type: "tel", autocomplete: "tel" })),
    row(
      el("div", { class: "field" }, el("label", { for: "addr_state", text: "State" }), stateSelect),
      mk("city", "City", "", { required: "", autocomplete: "address-level2" })
    ),
    mk("street", "Street address", "", { required: "", autocomplete: "street-address" }),
    mk("landmark", "Landmark (optional)", "", {}),
    el(
      "div",
      { class: "order-actions" },
      el("button", { class: "btn btn-dark", type: "submit" }, "Save address"),
      el("button", { class: "btn btn-ghost", type: "button", onclick: () => { state.addingAddress = false; render(); } }, "Cancel")
    )
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const data = await api.post("/api/addresses", {
        fullName: fd.get("fullName").trim(),
        phone: fd.get("phone").trim(),
        state: fd.get("state"),
        city: fd.get("city").trim(),
        street: fd.get("street").trim(),
        landmark: (fd.get("landmark") || "").trim(),
        isDefault: state.addresses.length === 0,
      });
      const fresh = await api.get("/api/addresses");
      state.addresses = fresh.addresses || state.addresses;
      state.addressId = data.address?.id || state.addresses[0]?.id || null;
      state.addingAddress = false;
      toast("Address saved", "success");
      render();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      btn.disabled = false;
    }
  });
  return form;
}

function render() {
  const root = qs("[data-checkout]");
  if (!state.lines.length) {
    root.replaceChildren(
      emptyState({ title: "Your cart is empty", text: "Add items before checking out.", href: "/shop.html", label: "Go to shop" })
    );
    return;
  }

  const pickupAvailable = state.settings?.commerce?.enablePickup !== false;
  const paystackAvailable = state.settings?.payments?.enablePaystack !== false;
  if (!paystackAvailable && state.paymentMethod === "paystack") state.paymentMethod = "cod";
  const codOk = codAvailable();
  if (!codOk && state.paymentMethod === "cod") state.paymentMethod = "paystack";

  const steps = el(
    "div",
    { class: "checkout-main" },
    el(
      "section",
      { class: "checkout-card" },
      el("h2", { text: "1. Contact" }),
      el(
        "div",
        { class: "summary-row", style: "padding:0" },
        el("span", {}, `${state.user.name} · ${state.user.email}`, el("br"), el("span", { class: "muted", style: "font-size:12px", text: "Signed in" })),
        el("a", { class: "link-sm", href: "/account.html" }, "Edit")
      )
    ),
    el(
      "section",
      { class: "checkout-card" },
      el("h2", { text: "2. Delivery method" }),
      el(
        "div",
        { class: "option-grid" },
        el(
          "label",
          { class: "option-card" },
          el("input", {
            type: "radio",
            name: "delivery",
            value: "delivery",
            checked: state.deliveryMethod === "delivery",
            onchange: () => { state.deliveryMethod = "delivery"; render(); },
          }),
          el("div", { class: "option-body" }, el("strong", { text: "Door delivery" }), el("span", { text: "Delivered to your address nationwide." }))
        ),
        pickupAvailable
          ? el(
              "label",
              { class: "option-card" },
              el("input", {
                type: "radio",
                name: "delivery",
                value: "pickup",
                checked: state.deliveryMethod === "pickup",
                onchange: () => { state.deliveryMethod = "pickup"; render(); },
              }),
              el(
                "div",
                { class: "option-body" },
                el("strong", { text: "Store pickup (free)" }),
                el("span", { text: state.settings?.commerce?.pickupAddress || "Pick up from our store." })
              )
            )
          : null
      )
    )
  );

  if (state.deliveryMethod === "delivery") {
    const addrSection = el(
      "section",
      { class: "checkout-card" },
      el("h2", { text: "3. Delivery address" })
    );
    if (state.addresses.length) {
      const list = el("div", { class: "addr-list" }, state.addresses.map(addressOption));
      addrSection.append(list);
    } else {
      addrSection.append(el("p", { class: "muted", text: "Add a delivery address to continue." }));
    }
    if (state.addingAddress) {
      addrSection.append(addressForm());
    } else {
      addrSection.append(
        el(
          "button",
          { class: "btn btn-outline btn-sm", type: "button", style: "margin-top:12px", onclick: () => { state.addingAddress = true; render(); } },
          state.addresses.length ? "Add another address" : "Add delivery address"
        )
      );
    }
    steps.append(addrSection);
  } else {
    steps.append(
      el(
        "section",
        { class: "checkout-card" },
        el("h2", { text: "3. Pickup details" }),
        el("p", { class: "muted", text: state.settings?.commerce?.pickupAddress || "You will be notified when your order is ready for pickup." })
      )
    );
  }

  const paySection = el(
    "section",
    { class: "checkout-card" },
    el("h2", { text: "4. Payment" }),
    el(
      "div",
      { class: "option-grid" },
      paystackAvailable
        ? el(
            "label",
            { class: "option-card" },
            el("input", {
              type: "radio",
              name: "payment",
              value: "paystack",
              checked: state.paymentMethod === "paystack",
              onchange: () => { state.paymentMethod = "paystack"; render(); },
            }),
            el("div", { class: "option-body" }, el("strong", { text: "Pay with card (Paystack)" }), el("span", { text: "Secure card, bank and USSD payments." }))
          )
        : null,
      el(
        "label",
        { class: `option-card${codOk ? "" : " is-disabled"}` },
        el("input", {
          type: "radio",
          name: "payment",
          value: "cod",
          checked: state.paymentMethod === "cod",
          disabled: !codOk,
          onchange: () => { state.paymentMethod = "cod"; render(); },
        }),
        el(
          "div",
          { class: "option-body" },
          el("strong", { text: "Pay on delivery (cash)" }),
          el("span", { text: codOk ? "Pay the rider when your order arrives." : "Not available for the selected delivery area." })
        )
      )
    )
  );
  steps.append(paySection);

  // Summary
  const couponForm = el(
    "form",
    { class: "coupon-form" },
    el("input", { class: "input input-sm", name: "code", placeholder: "Coupon code", value: state.coupon?.code || "" }),
    el("button", { class: "btn btn-outline btn-sm", type: "submit" }, "Apply")
  );
  if (state.coupon) {
    couponForm.append(
      el("button", { class: "link-sm", type: "button", onclick: () => { state.coupon = null; render(); } }, "Remove")
    );
  }
  couponForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = couponForm.code.value.trim().toUpperCase();
    if (!code) return;
    try {
      state.coupon = await api.post("/api/coupons/validate", { code, items: orderItemsPayload(readCart()) });
      toast(`Coupon ${state.coupon.code} applied`, "success");
      render();
    } catch (err) {
      state.coupon = null;
      toast(errorMessage(err), "error");
    }
  });

  const submitBtn = el(
    "button",
    { class: "btn btn-dark btn-lg btn-block", type: "submit", disabled: state.submitting },
    state.submitting ? "Placing order…" : state.paymentMethod === "paystack" ? "Pay securely" : "Place order"
  );

  const form = el(
    "form",
    { class: "summary-card", novalidate: "" },
    el("h2", { text: "Order summary" }),
    el(
      "div",
      { class: "order-items" },
      state.lines.map((l) =>
        el(
          "div",
          { class: "summary-row", style: "padding:2px 0" },
          el("span", {}, `${l.name}${l.variantName ? ` (${l.variantName})` : ""} × ${l.quantity}`),
          el("span", { text: formatMoney(l.priceKobo * l.quantity) })
        )
      )
    ),
    el("div", { class: "summary-row" }, el("span", { text: "Subtotal" }), el("strong", { text: formatMoney(subtotal()) })),
    state.coupon
      ? el("div", { class: "summary-row" }, el("span", { text: `Discount (${state.coupon.code})` }), el("strong", { text: `−${formatMoney(discount())}` }))
      : null,
    el(
      "div",
      { class: "summary-row" },
      el("span", { text: "Delivery" }),
      el(
        "span",
        { text: state.deliveryMethod === "pickup" ? "Free" : selectedZone() ? formatMoney(deliveryFee()) : "Select address" }
      )
    ),
    couponForm,
    el("div", { class: "summary-row total" }, el("span", { text: "Total" }), el("strong", { text: formatMoney(total()) })),
    submitBtn,
    el("p", { class: "pay-note", text: "Final totals and stock are confirmed securely by our server when you place the order." })
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.submitting) return;
    if (state.deliveryMethod === "delivery" && !state.addressId) {
      toast("Please choose a delivery address", "error");
      return;
    }
    state.submitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "Placing order…";
    try {
      const payload = {
        items: orderItemsPayload(readCart()),
        deliveryMethod: state.deliveryMethod,
        paymentMethod: state.paymentMethod,
        addressId: state.deliveryMethod === "delivery" ? state.addressId : null,
        couponCode: state.coupon?.code || null,
      };
      const data = await api.post("/api/orders", payload);
      const orderNumber = data.order.order_number;
      clearCart();
      syncCartToServer();
      if (state.paymentMethod === "paystack") {
        const pay = await api.post(`/api/orders/${encodeURIComponent(orderNumber)}/pay`, {});
        window.location.href = pay.authorizationUrl;
      } else {
        window.location.href = `/order-success.html?order=${encodeURIComponent(orderNumber)}`;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.href = `/login.html?next=${encodeURIComponent("/checkout.html")}`;
        return;
      }
      if (err.code === "stock_unavailable" && Array.isArray(err.details)) {
        toast(err.details.map((d) => d.reason).join(" "), "error", 7000);
      } else {
        toast(errorMessage(err), "error", 7000);
      }
      state.submitting = false;
      render();
    }
  });

  root.replaceChildren(el("div", { class: "checkout-layout" }, steps, form));
}

async function main() {
  initHeader();
  initFooter();

  const user = await getMe({ force: true });
  if (!user) {
    window.location.href = `/login.html?next=${encodeURIComponent("/checkout.html")}`;
    return;
  }
  state.user = user;

  if (!user.emailVerified) {
    qs("[data-checkout]").replaceChildren(
      el(
        "div",
        { class: "checkout-card" },
        el("h2", { text: "Verify your email to check out" }),
        el("p", { class: "muted", text: "We sent a verification link to your email. Verify your address, then come back to complete your order." }),
        el("a", { class: "btn btn-dark", href: "/account.html" }, "Open account settings")
      )
    );
    return;
  }

  if (!readCart().length) {
    qs("[data-checkout]").replaceChildren(
      emptyState({ title: "Your cart is empty", text: "Add items before checking out.", href: "/shop.html", label: "Go to shop" })
    );
    return;
  }

  try {
    const [settings, addressesRes, zonesRes] = await Promise.all([
      loadSettings(),
      api.get("/api/addresses"),
      api.get("/api/delivery-zones"),
    ]);
    state.settings = settings;
    state.addresses = addressesRes.addresses || [];
    state.zones = zonesRes.zones || [];
  } catch (err) {
    toast(errorMessage(err), "error");
  }

  state.addressId = state.addresses.find((a) => a.isDefault)?.id || state.addresses[0]?.id || null;
  await refreshLines();
  render();
}

main();
