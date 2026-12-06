import { api } from "../api.js";
import { formatMoney, formatDate, getMe } from "../store.js";
import { initHeader } from "../header.js";
import { initFooter } from "../footer.js";
import { el, qs, icon, param, statusBadge, setMeta } from "../ui.js";

function messageFor(order) {
  if (!order) return "Thank you! Your order has been received.";
  if (order.payment_method === "cod") return "Your order is confirmed. Please have the exact amount ready for the rider.";
  switch (order.payment_status) {
    case "paid":
      return "Payment received. We are preparing your order.";
    case "failed":
      return "Payment was not completed. You can retry payment from your account.";
    default:
      return "We are confirming your payment. This page updates once Paystack notifies us.";
  }
}

function render(orderNumber, order) {
  const mount = qs("[data-success]");
  mount.replaceChildren(
    el(
      "div",
      { class: "track-card", style: "margin-top:32px;text-align:center" },
      el("div", { class: "empty-icon", style: "margin:0 auto 16px;color:var(--success)" }, icon("check")),
      el("h1", { text: "Order placed", style: "font-size:28px" }),
      el("p", { class: "muted", text: messageFor(order) }),
      el(
        "p",
        { style: "margin-top:16px" },
        el("strong", { text: "Order number: " }),
        el("span", { style: "font-family:monospace;font-size:15px", text: orderNumber })
      ),
      order
        ? el(
            "div",
            { class: "stack-sm", style: "margin-top:24px;text-align:left" },
            el(
              "div",
              { class: "summary-row" },
              el("span", { text: "Status" }),
              statusBadge(order.status)
            ),
            el("div", { class: "summary-row" }, el("span", { text: "Placed" }), el("span", { text: formatDate(order.created_at) })),
            el("div", { class: "summary-row" }, el("span", { text: "Items" }), el("span", { text: String(order.items?.length || 0) })),
            el("div", { class: "summary-row total" }, el("span", { text: "Total" }), el("span", { text: formatMoney(order.total_kobo) }))
          )
        : null,
      el(
        "div",
        { class: "order-actions", style: "justify-content:center;margin-top:24px" },
        el("a", { class: "btn btn-dark", href: `/account.html#orders` }, "View my orders"),
        el("a", { class: "btn btn-outline", href: "/shop.html" }, "Continue shopping"),
        order?.payment_status !== "paid" && order?.payment_method === "paystack"
          ? el("button", { class: "btn btn-primary", type: "button", onclick: () => retryPay(orderNumber) }, "Retry payment")
          : null
      ),
      el("p", { class: "muted", style: "font-size:12px;margin-top:16px", text: "A confirmation email is on its way. Keep your order number safe." })
    )
  );
}

async function retryPay(orderNumber) {
  try {
    const pay = await api.post(`/api/orders/${encodeURIComponent(orderNumber)}/pay`, {});
    window.location.href = pay.authorizationUrl;
  } catch (err) {
    alert(err.message || "Could not start payment");
  }
}

async function main() {
  initHeader();
  initFooter();
  setMeta({ title: "Order Confirmation — Kin8ix E-Commerce" });
  const orderNumber = param("order");
  if (!orderNumber) {
    qs("[data-success]").replaceChildren(
      el(
        "div",
        { class: "track-card", style: "margin-top:32px;text-align:center" },
        el("h1", { text: "No order selected" }),
        el("p", { class: "muted", text: "Open your account to see your orders." }),
        el("a", { class: "btn btn-dark", href: "/account.html#orders" }, "Go to my orders")
      )
    );
    return;
  }

  const me = await getMe();
  if (!me) {
    render(orderNumber, null);
    return;
  }

  let order = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const data = await api.get(`/api/orders/${encodeURIComponent(orderNumber)}`);
      order = data.order;
      if (order.payment_status === "paid" || order.payment_method === "cod") break;
    } catch {
      break;
    }
    if (order?.payment_status === "pending") await new Promise((r) => setTimeout(r, 2500));
  }
  render(orderNumber, order);
}

main();
