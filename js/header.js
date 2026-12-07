import { loadSettings, cartCount, getMe, logout } from "./store.js";
import { el, icon, qs } from "./ui.js";
import { api } from "./api.js";

let categoriesCache = null;

async function loadCategories() {
  if (categoriesCache) return categoriesCache;
  try {
    const data = await api.get("/api/categories");
    categoriesCache = data.categories || [];
  } catch {
    categoriesCache = [];
  }
  return categoriesCache;
}

function searchForm(extraClass = "") {
  const form = el("form", { class: `header-search ${extraClass}`, role: "search" });
  form.innerHTML = `
    <input type="search" name="q" placeholder="Search phones, laptops, consoles..." aria-label="Search products" />
    <button type="submit" aria-label="Search">${icon("search").outerHTML}</button>`;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = form.querySelector("input").value.trim();
    window.location.href = q ? `/shop.html?q=${encodeURIComponent(q)}` : "/shop.html";
  });
  return form;
}

function navLink(href, label, active) {
  return el("a", { class: `nav-link${active ? " is-active" : ""}`, href }, label);
}

export async function initHeader() {
  const mount = qs("[data-header]");
  if (!mount) return;

  let settings = null;
  try {
    settings = await loadSettings();
  } catch {
    settings = null;
  }
  const categories = await loadCategories();
  const path = window.location.pathname;

  const storeName = settings?.general?.storeName || "Kin8ix E-Commerce";
  const logo = settings?.general?.logoLight || "/images/brand/kin8ix-logo-light.png";
  const announcement = settings?.appearance?.announcementBar;

  const brand = el(
    "a",
    { class: "brand", href: "/", "aria-label": `${storeName} home` },
    logo
      ? el("img", { src: logo, alt: "" })
      : el("span", { class: "brand-mark", text: "8" }),
    el("span", { class: "visually-hidden", text: storeName })
  );

  const cartBadge = el("span", { class: "count-badge", "data-cart-count": "", text: "0" });
  cartBadge.hidden = cartCount() === 0;
  cartBadge.textContent = String(cartCount());

  const accountIcon = el("span", { class: "header-action__icon" }, icon("user"));
  const accountAction = el(
    "a",
    { class: "header-action", href: "/login.html", "data-account-link": "" },
    accountIcon,
    el("span", { "data-account-label": "", text: "Sign in" })
  );

  const actions = el(
    "div",
    { class: "header-actions" },
    el("button", {
      class: "header-action menu-toggle",
      type: "button",
      "aria-label": "Open menu",
      onclick: () => document.body.classList.add("drawer-open"),
    }, icon("menu")),
    accountAction,
    el(
      "a",
      { class: "header-action", href: "/account.html#wishlist", "aria-label": "Wishlist" },
      icon("heart"),
      el("span", { text: "Wishlist" })
    ),
    el(
      "a",
      { class: "header-action", href: "/cart.html", "aria-label": "Cart" },
      icon("cart"),
      el("span", { text: "Cart" }),
      cartBadge
    )
  );

  const headerMain = el(
    "div",
    { class: "container header-main" },
    brand,
    searchForm(),
    actions
  );

  const mobileSearch = el("div", { class: "container header-mobile-search" }, searchForm());

  const deals = el(
    "div",
    { class: "nav-dropdown" },
    el("a", { class: "nav-link nav-highlight", href: "/shop.html?flash=1" }, "Flash Deals"),
  );

  const categoryNav = el("div", { class: "nav-dropdown" });
  categoryNav.append(el("button", { class: "nav-link", type: "button" }, "Categories", icon("chevron", "icon").cloneNode(true)));
  const menu = el("div", { class: "nav-dropdown-menu" });
  menu.append(el("a", { href: "/shop.html", text: "All products" }));
  for (const cat of categories) {
    menu.append(el("a", { href: `/shop.html?category=${encodeURIComponent(cat.slug)}`, text: cat.name }));
    for (const child of cat.children || []) {
      menu.append(
        el("a", {
          class: "sub",
          href: `/shop.html?category=${encodeURIComponent(child.slug)}`,
          text: child.name,
        })
      );
    }
  }
  categoryNav.append(menu);

  const nav = el(
    "nav",
    { class: "nav-bar", "aria-label": "Primary" },
    el(
      "div",
      { class: "container nav-inner" },
      navLink("/", "Home", path === "/" || path === "/index.html"),
      navLink("/shop.html", "Shop", path.includes("shop") || path.includes("product")),
      categoryNav,
      deals,
      navLink("/track-order.html", "Track Order", path.includes("track")),
      navLink("/contact.html", "Contact", path.includes("contact")),
      el("div", { class: "nav-spacer" }),
      settings?.general?.maintenanceMode
        ? el("span", { class: "badge badge-warning", text: "Maintenance mode" })
        : null
    )
  );

  const shell = el("header", { class: "site-header" });
  if (announcement?.enabled && announcement.text) {
    const bar = el("div", { class: "announcement" });
    bar.append(announcement.link ? el("a", { href: announcement.link, text: announcement.text }) : announcement.text);
    shell.append(bar);
  }
  shell.append(headerMain, mobileSearch, nav);
  mount.replaceWith(shell);

  if (settings?.general?.favicon) {
    let link = document.querySelector('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.append(link);
    }
    link.href = settings.general.favicon;
  }

  // Mobile drawer
  const drawer = el(
    "div",
    { class: "drawer", role: "dialog", "aria-modal": "true", "aria-label": "Menu" },
    el(
      "div",
      { class: "drawer-head" },
      el(
        "span",
        { class: "brand" },
        el("img", { src: logo, alt: "" }),
        el("span", { class: "visually-hidden", text: storeName })
      ),
      el("button", {
        class: "btn btn-ghost btn-icon",
        type: "button",
        "aria-label": "Close menu",
        onclick: () => document.body.classList.remove("drawer-open"),
      }, icon("close"))
    ),
    el(
      "div",
      { class: "drawer-body" },
      el(
        "div",
        { class: "drawer-group" },
        el("h4", { text: "Shop by category" }),
        el("a", { class: "drawer-link", href: "/shop.html" }, "All products"),
        categories.map((c) =>
          el("a", { class: "drawer-link", href: `/shop.html?category=${encodeURIComponent(c.slug)}` }, c.name)
        )
      ),
      el(
        "div",
        { class: "drawer-group" },
        el("h4", { text: "Store" }),
        el("a", { class: "drawer-link", href: "/shop.html?flash=1" }, "Flash deals"),
        el("a", { class: "drawer-link", href: "/track-order.html" }, "Track order"),
        el("a", { class: "drawer-link", href: "/contact.html" }, "Contact us"),
        el("a", { class: "drawer-link", href: "/page.html?slug=about" }, "About us")
      ),
      el(
        "div",
        { class: "drawer-group", "data-drawer-account": "" },
        el("h4", { text: "Account" }),
        el("a", { class: "drawer-link", href: "/login.html" }, "Sign in / Register")
      )
    )
  );

  const backdrop = el("div", {
    class: "drawer-backdrop",
    onclick: () => document.body.classList.remove("drawer-open"),
  });
  document.body.append(backdrop, drawer);

  const updateCartBadges = () => {
    const count = cartCount();
    for (const b of document.querySelectorAll("[data-cart-count]")) {
      b.textContent = String(count);
      b.hidden = count === 0;
    }
  };
  window.addEventListener("king:cart", updateCartBadges);
  updateCartBadges();

  const user = await getMe();
  if (user) {
    const label = document.querySelector("[data-account-label]");
    if (label) label.textContent = (user.name || "Account").split(" ")[0];
    if (user.avatarUrl) {
      accountIcon.replaceChildren(
        el("img", { class: "header-avatar", src: user.avatarUrl, alt: "" })
      );
    }
    accountAction.href = "/account.html";
    const drawerAccount = document.querySelector("[data-drawer-account]");
    if (drawerAccount) {
      drawerAccount.replaceChildren(
        el("h4", { text: "Account" }),
        el("a", { class: "drawer-link", href: "/account.html" }, "My account"),
        el("a", { class: "drawer-link", href: "/account.html#orders" }, "My orders"),
        el("a", { class: "drawer-link", href: "/account.html#wishlist" }, "Wishlist"),
        el("button", { class: "drawer-link", type: "button", onclick: logout }, "Sign out")
      );
    }
    if (user.role === "admin" || user.role === "super_admin") {
      document.querySelector(".drawer-body")?.append(
        el("div", { class: "drawer-group" }, el("h4", { text: "Admin" }), el("a", { class: "drawer-link", href: "/admin/" }, "Open dashboard"))
      );
    }
  }
}
