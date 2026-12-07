import { loadSettings } from "./store.js";
import { api } from "./api.js";
import { el, icon, qs, toast } from "./ui.js";

const SOCIALS = [
  ["facebook", "Facebook"],
  ["instagram", "Instagram"],
  ["x", "X"],
  ["tiktok", "TikTok"],
  ["youtube", "YouTube"],
  ["linkedin", "LinkedIn"],
  ["telegram", "Telegram"],
];

export async function initFooter() {
  const mount = qs("[data-footer]");
  if (!mount) return;

  let settings = null;
  try {
    settings = await loadSettings();
  } catch {
    settings = null;
  }

  const contact = settings?.contact || {};
  const social = settings?.social || {};
  const appearance = settings?.appearance || {};
  const legal = settings?.legal || {};
  const storeName = settings?.general?.storeName || "Kin8ix E-Commerce";
  const year = new Date().getFullYear();

  const newsletter = el(
    "form",
    { class: "newsletter-form", novalidate: "" },
    el("input", { type: "email", name: "email", placeholder: "Your email address", required: "", "aria-label": "Email for newsletter" }),
    el("button", { class: "btn btn-primary btn-sm", type: "submit" }, "Subscribe")
  );
  newsletter.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = newsletter.querySelector("input");
    const email = input.value.trim();
    if (!email) return;
    const btn = newsletter.querySelector("button");
    btn.disabled = true;
    try {
      await api.post("/api/newsletter", { email });
      toast("You are subscribed. Welcome!", "success");
      newsletter.reset();
    } catch (err) {
      toast(err.message || "Subscription failed", "error");
    } finally {
      btn.disabled = false;
    }
  });

  const footer = el(
    "footer",
    { class: "site-footer" },
    el(
      "div",
      { class: "container footer-grid" },
      el(
        "div",
        { class: "footer-brand" },
        el(
          "span",
          { class: "brand" },
          el("img", { src: settings?.general?.logoDark || "/images/brand/kin8ix-logo-dark.png", alt: "" }),
          el("span", { class: "visually-hidden", text: storeName })
        ),
        el("p", { text: appearance.footerAbout || "Nigeria's home of authentic gadgets." }),
        el(
          "div",
          { class: "footer-social" },
          SOCIALS.filter(([key]) => social[key]).map(([key, label]) =>
            el("a", { href: social[key], target: "_blank", rel: "noopener noreferrer", "aria-label": label }, label[0])
          )
        )
      ),
      el(
        "div",
        {},
        el("h4", { text: "Shop" }),
        el(
          "ul",
          { class: "footer-links" },
          el("li", {}, el("a", { href: "/shop.html" }, "All products")),
          el("li", {}, el("a", { href: "/shop.html?flash=1" }, "Flash deals")),
          el("li", {}, el("a", { href: "/shop.html?new=1" }, "New arrivals")),
          el("li", {}, el("a", { href: "/shop.html?featured=1" }, "Featured")),
          el("li", {}, el("a", { href: "/track-order.html" }, "Track order"))
        )
      ),
      el(
        "div",
        {},
        el("h4", { text: "Help" }),
        el(
          "ul",
          { class: "footer-links" },
          el("li", {}, el("a", { href: "/page.html?slug=about" }, "About us")),
          el("li", {}, el("a", { href: "/page.html?slug=shipping-delivery" }, "Shipping & delivery")),
          el("li", {}, el("a", { href: "/page.html?slug=returns" }, "Returns policy")),
          el("li", {}, el("a", { href: "/page.html?slug=faq" }, "FAQs")),
          el("li", {}, el("a", { href: "/contact.html" }, "Contact us"))
        )
      ),
      el(
        "div",
        {},
        el("h4", { text: "Stay in the loop" }),
        el("p", { style: "font-size:13.5px;color:#9aa7bd", text: "Deals and new arrivals, straight to your inbox." }),
        newsletter,
        el(
          "ul",
          { class: "footer-contact", style: "margin-top:24px" },
          contact.phones?.[0] ? el("li", { style: "margin-top:8px" }, icon("phone"), contact.phones[0]) : null,
          contact.supportEmail ? el("li", {}, icon("mail"), contact.supportEmail) : null,
          contact.address ? el("li", {}, icon("pin"), contact.address) : null
        )
      )
    ),
    el(
      "div",
      { class: "container footer-bottom" },
      el("span", {}, `\u00A9 ${year} ${storeName}. All rights reserved.`),
      el(
        "div",
        { class: "legal" },
        el("a", { href: `/page.html?slug=${encodeURIComponent(legal.termsSlug || "terms")}` }, "Terms"),
        el("a", { href: `/page.html?slug=${encodeURIComponent(legal.privacySlug || "privacy")}` }, "Privacy"),
        el("span", { text: "Secure payments by Paystack" })
      )
    )
  );

  mount.replaceWith(footer);

  const cookieText = legal.cookieBannerText;
  if (cookieText && !localStorage.getItem("king_cookie_ok")) {
    const banner = el(
      "div",
      { class: "cookie-banner", role: "region", "aria-label": "Cookie notice" },
      el("p", { style: "margin:0;font-size:13px", text: cookieText }),
      el("button", {
        class: "btn btn-dark btn-sm",
        type: "button",
        onclick: () => {
          localStorage.setItem("king_cookie_ok", "1");
          banner.hidden = true;
        },
      }, "Got it")
    );
    document.body.append(banner);
  }
}
