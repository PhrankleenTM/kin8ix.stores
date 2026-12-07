import { api } from "../api.js";
import { loadSettings } from "../store.js";
import { initHeader } from "../header.js";
import { initFooter } from "../footer.js";
import {
  el,
  icon,
  qs,
  productGrid,
  renderSkeletons,
  imgWithFallback,
} from "../ui.js";

function heroSlide(banner, index) {
  const img = banner.imageDesktopUrl || banner.imageMobileUrl;
  const slide = el("div", { class: `hero-slide${index === 0 ? " is-active" : ""}` });
  if (img) {
    slide.append(el("img", { src: img, alt: "", loading: index === 0 ? "eager" : "lazy" }));
  }
  slide.append(
    el(
      "div",
      { class: "hero-content" },
      el("h1", { text: banner.heading || "" }),
      banner.subheading ? el("p", { text: banner.subheading }) : null,
      banner.buttonText
        ? el("a", { class: "btn btn-primary btn-lg", href: banner.buttonLink || "/shop.html" }, banner.buttonText)
        : null
    )
  );
  return slide;
}

function renderHero(banners) {
  const mount = qs("[data-hero]");
  if (!mount) return;
  if (!banners.length) {
    mount.remove();
    return;
  }
  const track = el("div", { class: "hero" }, banners.map(heroSlide));
  const dots = el("div", { class: "hero-dots" });
  const slides = [...track.querySelectorAll(".hero-slide")];
  let current = 0;
  let timer;

  const go = (i) => {
    current = (i + slides.length) % slides.length;
    slides.forEach((s, idx) => s.classList.toggle("is-active", idx === current));
    [...dots.children].forEach((d, idx) => d.classList.toggle("is-active", idx === current));
  };

  slides.forEach((_, idx) =>
    dots.append(el("button", { type: "button", "aria-label": `Slide ${idx + 1}`, onclick: () => { go(idx); restart(); } }))
  );
  dots.children[0]?.classList.add("is-active");

  const restart = () => {
    clearInterval(timer);
    if (slides.length > 1) timer = setInterval(() => go(current + 1), 6000);
  };

  let touchX = null;
  let touchY = null;
  track.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) return;
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
      clearInterval(timer);
    },
    { passive: true }
  );
  track.addEventListener(
    "touchend",
    (e) => {
      if (touchX === null) return;
      const dx = e.changedTouches[0].clientX - touchX;
      const dy = e.changedTouches[0].clientY - touchY;
      touchX = null;
      touchY = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(current + (dx < 0 ? 1 : -1));
      restart();
    },
    { passive: true }
  );
  track.addEventListener("touchcancel", () => {
    touchX = null;
    touchY = null;
    restart();
  });

  track.append(dots);
  mount.replaceChildren(track);
  restart();
}

function renderTrust(badges) {
  const mount = qs("[data-trust]");
  mount.replaceChildren(
    ...badges.map((b) =>
      el(
        "div",
        { class: "trust-badge" },
        el("span", { class: "tb-icon" }, icon(b.icon || "shield")),
        el("div", {}, el("h4", { text: b.title }), el("p", { text: b.description }))
      )
    )
  );
}

function renderCategories(categories) {
  const mount = qs("[data-categories]");
  const top = categories.slice(0, 8);
  mount.replaceChildren(
    ...top.map((c) => {
      const media = c.imageUrl
        ? imgWithFallback(c.imageUrl, c.name, c.name)
        : el("span", { text: c.name.slice(0, 1) });
      return el(
        "a",
        { class: "category-tile", href: `/shop.html?category=${encodeURIComponent(c.slug)}` },
        el("div", { class: "thumb" }, media),
        el("span", { text: c.name })
      );
    })
  );
}

function renderBrands(brands) {
  const mount = qs("[data-brands]");
  mount.replaceChildren(
    ...brands.map((b) =>
      el(
        "a",
        { class: "brand-chip", href: `/shop.html?brand=${encodeURIComponent(b.slug)}`, title: b.name },
        b.logoUrl ? imgWithFallback(b.logoUrl, b.name, b.name) : el("span", { text: b.name })
      )
    )
  );
}

function startCountdown(products) {
  const badge = qs("[data-countdown]");
  if (!badge) return;
  const ends = products
    .map((p) => p.flashDealEndsAt)
    .filter(Boolean)
    .map((d) => new Date(d).getTime())
    .filter((t) => t > Date.now());
  if (!ends.length) {
    badge.hidden = true;
    return;
  }
  const end = Math.min(...ends);
  const tick = () => {
    const diff = end - Date.now();
    if (diff <= 0) {
      badge.textContent = "Ended";
      clearInterval(handle);
      return;
    }
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    badge.textContent = `Ends in ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };
  tick();
  const handle = setInterval(tick, 1000);
}

async function main() {
  initHeader();
  initFooter();
  loadSettings().catch(() => {});

  const skeletonTargets = ["[data-flash]", "[data-new]", "[data-best]"];
  for (const sel of skeletonTargets) {
    const node = qs(sel);
    if (node) renderSkeletons(node, 4);
  }

  let data;
  try {
    data = await api.get("/api/home");
  } catch {
    for (const sel of skeletonTargets) {
      const node = qs(sel);
      if (node) node.replaceChildren(el("p", { class: "muted", text: "We could not load products right now. Please refresh." }));
    }
    return;
  }

  renderHero(data.banners || []);
  renderTrust(data.trustBadges || []);
  renderCategories(data.categories || []);
  renderBrands(data.brands || []);

  const flash = data.flashDeals || [];
  qs("[data-flash]").replaceChildren();
  if (flash.length) qs("[data-flash]").append(...productGrid(flash).children);
  else qs('[data-section="flash_deals"]')?.remove();

  qs("[data-new]").replaceChildren();
  if ((data.newArrivals || []).length) {
    qs("[data-new]").append(...productGrid(data.newArrivals).children);
  } else qs('[data-section="new_arrivals"]')?.remove();

  qs("[data-best]").replaceChildren();
  if ((data.bestSellers || []).length) {
    qs("[data-best]").append(...productGrid(data.bestSellers).children);
  } else qs('[data-section="best_sellers"]')?.remove();

  if (!(data.featured || []).length) qs('[data-section="featured_categories"]')?.remove();
  if (!(data.brands || []).length) qs('[data-section="brand_strip"]')?.remove();
  if (!(data.trustBadges || []).length) qs('[data-section="trust_badges"]')?.remove();

  startCountdown(flash);

  // Honour admin ordering / titles of enabled home sections.
  const mainEl = qs("#main");
  const enabled = data.sections || [];
  const enabledKeys = new Set(enabled.map((s) => s.key));
  for (const section of document.querySelectorAll("#main [data-section]")) {
    const key = section.dataset.section;
    if (!enabledKeys.has(key)) {
      section.remove();
      continue;
    }
    const meta = enabled.find((s) => s.key === key);
    const title = section.querySelector("[data-title]");
    if (title && meta?.title) title.textContent = meta.title;
  }
  for (const meta of enabled) {
    const section = qs(`#main [data-section="${meta.key}"]`);
    if (section) mainEl.append(section);
  }
}

main();
