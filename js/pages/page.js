import { api, errorMessage } from "../api.js";
import { initHeader } from "../header.js";
import { initFooter } from "../footer.js";
import { el, qs, param, setMeta, emptyState } from "../ui.js";

function sanitizeHtml(html) {
  const template = document.createElement("template");
  template.innerHTML = html || "";
  template.content.querySelectorAll("script,style,iframe,object,embed,link,meta").forEach((n) => n.remove());
  template.content.querySelectorAll("*").forEach((node) => {
    [...node.attributes].forEach((attr) => {
      const name = attr.name.toLowerCase();
      const value = String(attr.value || "").trim().toLowerCase();
      if (name.startsWith("on") || (["src", "href", "action"].includes(name) && value.startsWith("javascript:"))) {
        node.removeAttribute(attr.name);
      }
    });
  });
  return template.innerHTML;
}

async function main() {
  initHeader();
  initFooter();
  const slug = param("slug");
  if (!slug) {
    qs("[data-page]").replaceChildren(emptyState({ title: "Page not found", text: "The page you requested does not exist.", href: "/", label: "Go home" }));
    return;
  }
  try {
    const { page } = await api.get(`/api/pages/${encodeURIComponent(slug)}`);
    document.title = `${page.metaTitle || page.title} — Kin8ix E-Commerce`;
    setMeta({ title: document.title, description: page.metaDescription || "" });
    const body = el("div", { class: "page-body prose" });
    body.innerHTML = sanitizeHtml(page.content);
    qs("[data-page]").replaceChildren(
      el(
        "div",
        { class: "page-head" },
        el("nav", { class: "muted", style: "font-size:12px;margin-bottom:8px" }, el("a", { href: "/" }, "Home"), " / ", page.title),
        el("h1", { text: page.title })
      ),
      body
    );
  } catch (err) {
    const notFound = err.status === 404;
    qs("[data-page]").replaceChildren(
      emptyState({
        title: notFound ? "Page not found" : "Could not load page",
        text: notFound ? "This page may have moved." : errorMessage(err),
        href: "/",
        label: "Back home",
      })
    );
  }
}

main();
