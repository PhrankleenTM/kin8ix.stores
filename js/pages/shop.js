import { api } from "../api.js";
import { initHeader } from "../header.js";
import { initFooter } from "../footer.js";
import { el, qs, qsa, productGrid, renderSkeletons, emptyState, setMeta, param, icon } from "../ui.js";

const PAGE_SIZE = 24;
const state = {
  q: "",
  category: "",
  brand: "",
  minPriceKobo: "",
  maxPriceKobo: "",
  inStock: false,
  sort: "newest",
  page: 1,
  flash: false,
  isNew: false,
  featured: false,
};

function readUrl() {
  const sp = new URLSearchParams(window.location.search);
  state.q = sp.get("q") || "";
  state.category = sp.get("category") || "";
  state.brand = sp.get("brand") || "";
  state.minPriceKobo = sp.get("minPriceKobo") || "";
  state.maxPriceKobo = sp.get("maxPriceKobo") || "";
  state.inStock = sp.get("inStock") === "1";
  state.sort = sp.get("sort") || "newest";
  state.page = Math.max(1, Number(sp.get("page")) || 1);
  state.flash = sp.get("flash") === "1";
  state.isNew = sp.get("new") === "1";
  state.featured = sp.get("featured") === "1";
}

function buildQuery() {
  const sp = new URLSearchParams();
  if (state.q) sp.set("q", state.q);
  if (state.category) sp.set("category", state.category);
  if (state.brand) sp.set("brand", state.brand);
  if (state.minPriceKobo) sp.set("minPriceKobo", state.minPriceKobo);
  if (state.maxPriceKobo) sp.set("maxPriceKobo", state.maxPriceKobo);
  if (state.inStock) sp.set("inStock", "1");
  if (state.flash) sp.set("flash", "1");
  if (state.isNew) sp.set("new", "1");
  if (state.featured) sp.set("featured", "1");
  if (state.sort && state.sort !== "newest") sp.set("sort", state.sort);
  if (state.page > 1) sp.set("page", String(state.page));
  return sp;
}

function syncForm() {
  const form = qs("[data-filter-form]");
  form.q.value = state.q;
  form.minPrice.value = state.minPriceKobo ? Number(state.minPriceKobo) / 100 : "";
  form.maxPrice.value = state.maxPriceKobo ? Number(state.maxPriceKobo) / 100 : "";
  form.inStock.checked = state.inStock;
  qsa("[data-category-options] input").forEach((i) => (i.checked = i.value === state.category));
  qsa("[data-brand-options] input").forEach((i) => (i.checked = i.value === state.brand));
  qs("[data-sort]").value = state.sort;
}

async function loadFilterOptions() {
  try {
    const [cats, brands] = await Promise.all([api.get("/api/categories"), api.get("/api/brands")]);
    const catMount = qs("[data-category-options]");
    catMount.append(
      el(
        "label",
        { class: "checkbox" },
        el("input", { type: "radio", name: "category", value: "" }),
        "All categories"
      )
    );
    for (const c of cats.categories || []) {
      catMount.append(
        el(
          "label",
          { class: "checkbox" },
          el("input", { type: "radio", name: "category", value: c.slug }),
          c.name
        )
      );
      for (const child of c.children || []) {
        catMount.append(
          el(
            "label",
            { class: "checkbox sub" },
            el("input", { type: "radio", name: "category", value: child.slug }),
            child.name
          )
        );
      }
    }
    const brandMount = qs("[data-brand-options]");
    brandMount.append(el("label", { class: "checkbox" }, el("input", { type: "radio", name: "brand", value: "" }), "All brands"));
    for (const b of brands.brands || []) {
      brandMount.append(el("label", { class: "checkbox" }, el("input", { type: "radio", name: "brand", value: b.slug }), b.name));
    }
  } catch {
    /* filters are optional */
  }
}

function renderPagination(total) {
  const mount = qs("[data-pagination]");
  const pages = Math.ceil(total / PAGE_SIZE);
  if (pages <= 1) {
    mount.replaceChildren();
    return;
  }
  const nodes = [];
  const go = (p) => {
    state.page = p;
    const sp = buildQuery();
    window.history.replaceState(null, "", `?${sp.toString()}`);
    load();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  nodes.push(
    el("button", { class: "page-btn", type: "button", disabled: state.page <= 1, "aria-label": "Previous page", onclick: () => go(state.page - 1) }, icon("chevron"))
  );
  for (let p = 1; p <= pages; p += 1) {
    if (pages > 7 && p > 2 && p < pages - 1 && Math.abs(p - state.page) > 1) {
      if (nodes[nodes.length - 1]?.textContent !== "…") nodes.push(el("span", { class: "page-ellipsis", text: "…" }));
      continue;
    }
    nodes.push(
      el("button", { class: `page-btn${p === state.page ? " is-active" : ""}`, type: "button", onclick: () => go(p) }, String(p))
    );
  }
  nodes.push(
    el("button", { class: "page-btn", type: "button", disabled: state.page >= pages, "aria-label": "Next page", onclick: () => go(state.page + 1) }, icon("chevron"))
  );
  mount.replaceChildren(...nodes);
}

async function load() {
  const grid = qs("[data-products]");
  renderSkeletons(grid, 8);
  const sp = buildQuery();
  sp.set("limit", String(PAGE_SIZE));
  sp.set("page", String(state.page));

  let data;
  try {
    data = await api.get(`/api/products?${sp.toString()}`);
  } catch {
    grid.replaceChildren(el("p", { class: "muted", text: "Could not load products. Please try again." }));
    return;
  }

  qs("[data-result-count]").textContent =
    data.total === 0 ? "No products" : `${data.total.toLocaleString("en-NG")} product${data.total === 1 ? "" : "s"}`;

  if (!data.products.length) {
    grid.replaceChildren(emptyState({ title: "No products match your filters", text: "Try widening your search.", href: "/shop.html", label: "Reset filters" }));
    qs("[data-pagination]").replaceChildren();
    return;
  }
  grid.replaceChildren(...productGrid(data.products).children);
  renderPagination(data.total);
}

async function main() {
  initHeader();
  initFooter();
  readUrl();
  const head = [];
  if (state.flash) head.push("Flash Deals");
  if (state.isNew) head.push("New Arrivals");
  if (state.featured) head.push("Featured");
  const heading = head.length ? head.join(" · ") : state.category ? "" : "All Products";
  if (heading) {
    qs("[data-shop-title]").textContent = heading;
    qs("[data-breadcrumb-current]").textContent = heading;
    setMeta({ title: `${heading} — Kin8ix E-Commerce` });
  }

  await loadFilterOptions();

  if (state.category) {
    try {
      const cats = await api.get("/api/categories");
      const all = (cats.categories || []).flatMap((c) => [c, ...(c.children || [])]);
      const match = all.find((c) => c.slug === state.category);
      if (match) {
        qs("[data-shop-title]").textContent = match.name;
        qs("[data-breadcrumb-current]").textContent = match.name;
        setMeta({ title: `${match.name} — Kin8ix E-Commerce` });
      }
    } catch {
      /* ignore */
    }
  }

  syncForm();
  load();

  qs("[data-filter-form]").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    state.q = form.q.value.trim();
    state.category = qsa("[data-category-options] input").find((i) => i.checked)?.value || "";
    state.brand = qsa("[data-brand-options] input").find((i) => i.checked)?.value || "";
    state.minPriceKobo = form.minPrice.value ? String(Math.round(Number(form.minPrice.value) * 100)) : "";
    state.maxPriceKobo = form.maxPrice.value ? String(Math.round(Number(form.maxPrice.value) * 100)) : "";
    state.inStock = form.inStock.checked;
    state.page = 1;
    const sp = buildQuery();
    window.history.replaceState(null, "", `?${sp.toString()}`);
    const active = [state.category, state.brand].find(Boolean);
    if (active) {
      qs("[data-breadcrumb-current]").textContent = active;
    }
    load();
    document.body.classList.remove("filters-open");
  });

  qs("[data-sort]").addEventListener("change", (e) => {
    state.sort = e.target.value;
    state.page = 1;
    const sp = buildQuery();
    window.history.replaceState(null, "", `?${sp.toString()}`);
    load();
  });

  qs("[data-clear-filters]").addEventListener("click", () => {
    window.location.href = "/shop.html";
  });

  qs("[data-open-filters]").addEventListener("click", () => {
    document.body.classList.toggle("filters-open");
  });
}

main();
