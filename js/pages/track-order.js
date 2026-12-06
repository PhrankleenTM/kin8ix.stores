import { api, errorMessage } from "../api.js";
import { formatMoney, formatDate, formatDateTime } from "../store.js";
import { initHeader } from "../header.js";
import { initFooter } from "../footer.js";
import { el, qs, toast, statusBadge, param } from "../ui.js";

function label(value) {
  return String(value || "").replaceAll("_", " ");
}

function renderOrder(order) {
  const mount = qs("[data-track-result]");
  mount.replaceChildren(
    el(
      "div",
      { class: "track-result" },
      el(
        "div",
        { class: "order-card" },
        el(
          "div",
          { class: "order-card-head" },
          el(
            "div",
            {},
            el("strong", { text: order.orderNumber }),
            el("div", { class: "muted", style: "font-size:12px", text: `Placed ${formatDate(order.createdAt)}` })
          ),
          statusBadge(order.status)
        ),
        el(
          "div",
          { class: "summary-row" },
          el("span", { text: "Payment" }),
          el("span", { text: label(order.paymentStatus) })
        ),
        el(
          "div",
          { class: "summary-row" },
          el("span", { text: order.deliveryMethod === "pickup" ? "Pickup" : "Delivering to" }),
          el("span", { text: order.deliveryMethod === "pickup" ? "Store pickup" : `${order.city}, ${order.state}` })
        ),
        el("div", { class: "summary-row total" }, el("span", { text: "Total" }), el("span", { text: formatMoney(order.totalKobo) })),
        el("h3", { style: "font-size:14px;margin-top:16px", text: "Items" }),
        el(
          "div",
          { class: "order-items" },
          order.items.map((i) => el("div", { class: "summary-row", style: "padding:2px 0" }, el("span", { text: `${i.name}${i.variantName ? ` (${i.variantName})` : ""} × ${i.quantity}` }), el("span", { text: formatMoney(i.lineTotalKobo) })))
        ),
        el("h3", { style: "font-size:14px;margin-top:16px", text: "Progress" }),
        el(
          "ul",
          { class: "timeline" },
          order.history.map((h) =>
            el(
              "li",
              {},
              el("div", { class: "t-title", text: label(h.status) }),
              el("div", { class: "t-note", text: [h.note, formatDateTime(h.created_at)].filter(Boolean).join(" · ") })
            )
          )
        )
      )
    )
  );
}

async function track(orderNumber, email) {
  const mount = qs("[data-track-result]");
  mount.replaceChildren(el("div", { class: "skeleton", style: "height:180px;border-radius:12px;margin-top:24px" }));
  try {
    const data = await api.post("/api/track-order", { orderNumber, email });
    renderOrder(data.order);
  } catch (err) {
    mount.replaceChildren(
      el("div", { class: "alert alert-danger", style: "margin-top:24px", text: errorMessage(err) })
    );
  }
}

function main() {
  initHeader();
  initFooter();
  const form = qs("[data-track-form]");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const orderNumber = form.orderNumber.value.trim().toUpperCase();
    const email = form.email.value.trim();
    if (!orderNumber || !email) return;
    track(orderNumber, email);
  });
  const preset = param("order");
  if (preset) {
    form.orderNumber.value = preset;
    form.email.focus();
  }
}

main();
