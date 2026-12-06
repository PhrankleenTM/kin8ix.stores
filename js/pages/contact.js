import { api, errorMessage } from "../api.js";
import { loadSettings } from "../store.js";
import { initHeader } from "../header.js";
import { initFooter } from "../footer.js";
import { el, qs, icon, toast, setMeta } from "../ui.js";

let turnstileToken = "";

function infoCard(iconName, title, body, href) {
  return el(
    "div",
    { class: "contact-card" },
    icon(iconName, "icon"),
    el(
      "div",
      {},
      el("strong", { text: title }),
      el(
        "div",
        { class: "muted", style: "font-size:13px;margin-top:2px" },
        href ? el("a", { class: "link-plain", href, text: body }) : body
      )
    )
  );
}

function renderInfo(settings) {
  const c = settings.contact || {};
  const s = settings.social || {};
  const mount = qs("[data-contact-info]");
  const cards = [];
  if (c.supportEmail) cards.push(infoCard("mail", "Email", c.supportEmail, `mailto:${c.supportEmail}`));
  (c.phones || []).filter(Boolean).forEach((p) => cards.push(infoCard("phone", "Call", p, `tel:${p.replace(/\s+/g, "")}`)));
  if (c.whatsapp) cards.push(infoCard("phone", "WhatsApp", c.whatsapp, `https://wa.me/${c.whatsapp.replace(/\D/g, "")}`));
  if (c.address) cards.push(infoCard("pin", "Visit our store", c.address));
  if (c.businessHours) cards.push(infoCard("check", "Opening hours", c.businessHours));

  const socials = Object.entries(s).filter(([, v]) => v);
  const extras = [];
  if (c.mapsLink) {
    extras.push(
      el(
        "a",
        { class: "btn btn-outline btn-sm", href: c.mapsLink, target: "_blank", rel: "noopener", style: "margin-top:16px" },
        "Open in maps"
      )
    );
  }
  if (socials.length) {
    extras.push(
      el(
        "div",
        { style: "display:flex;gap:10px;margin-top:16px;flex-wrap:wrap" },
        socials.map(([name, url]) =>
          el("a", { class: "btn btn-ghost btn-sm", href: url, target: "_blank", rel: "noopener", text: name })
        )
      )
    );
  }
  mount.replaceChildren(
    el("div", { class: "stack" }, el("h2", { style: "font-size:18px", text: "Reach us" }), ...cards),
    ...extras
  );
}

async function renderFaqs() {
  try {
    const { faqs } = await api.get("/api/faqs");
    if (!faqs?.length) return;
    qs("[data-faq-section]").replaceChildren(
      el("h2", { style: "font-size:22px;margin-bottom:16px", text: "Frequently asked questions" }),
      el(
        "div",
        { class: "page-body", style: "padding:8px 20px" },
        faqs.map((f) =>
          el("details", { class: "faq-item" }, el("summary", { text: f.question }), el("p", { text: f.answer }))
        )
      )
    );
  } catch {
    /* faqs optional */
  }
}

function setupTurnstile(settings) {
  const key = settings.payments?.turnstileSiteKey;
  if (!key) return;
  const mount = qs("[data-turnstile]");
  const script = document.createElement("script");
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  script.async = true;
  script.onload = () => {
    window.turnstile?.render(mount, {
      sitekey: key,
      callback: (token) => { turnstileToken = token; },
      "error-callback": () => { turnstileToken = ""; },
      "expired-callback": () => { turnstileToken = ""; },
    });
  };
  document.head.append(script);
}

function setupForm() {
  const form = qs("[data-contact-form]");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await api.post("/api/contact", {
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        phone: form.phone.value.trim(),
        subject: form.subject.value.trim(),
        message: form.message.value.trim(),
        turnstileToken,
      });
      form.reset();
      toast("Thanks! Your message has been sent.", "success", 6000);
    } catch (err) {
      toast(errorMessage(err), "error", 6000);
    } finally {
      btn.disabled = false;
    }
  });
}

async function main() {
  initHeader();
  initFooter();
  setMeta({ title: "Contact Us — Kin8ix E-Commerce" });
  setupForm();
  try {
    const settings = await loadSettings();
    renderInfo(settings);
    setupTurnstile(settings);
  } catch {
    renderInfo({ contact: {}, social: {} });
  }
  renderFaqs();
}

main();
