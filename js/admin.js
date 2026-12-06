import { api, errorMessage } from "./api.js";
import { toast, qs, statusBadge } from "./ui.js";
import { loadSettings, formatMoney, formatDate, formatDateTime } from "./store.js";
import { uploadFile } from "./uploads.js";

const root = qs("#admin-root");
let me = null;
let routed = false;

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const naira = (k) => formatMoney(k || 0);
const isAdmin = (u) => u && (u.role === "admin" || u.role === "super_admin");

// --- auth ------------------------------------------------------------------

function renderLogin(message = "") {
  root.innerHTML = `
    <div class="admin-login">
      <div class="admin-login-card">
        <h1>Kin8ix Admin</h1>
        <p>Sign in with an administrator account.</p>
        ${message ? `<div class="alert alert-danger admin-alert">${esc(message)}</div>` : ""}
        <form data-login novalidate>
          <div class="field"><label for="login-email">Email</label>
            <input class="input" id="login-email" name="email" type="email" required autocomplete="username" /></div>
          <div class="field"><label for="login-password">Password</label>
            <input class="input" id="login-password" name="password" type="password" required autocomplete="current-password" /></div>
          <button class="btn btn-primary btn-block" type="submit">Sign in</button>
          <p class="hint" style="text-align:center"><a href="/">← Back to store</a></p>
        </form>
      </div>
    </div>`;

  const form = qs("[data-login]", root);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = qs("button", form);
    btn.disabled = true;
    btn.textContent = "Signing in…";
    try {
      await api("/api/auth/sign-in/email", {
        method: "POST",
        body: { email: form.email.value.trim(), password: form.password.value },
      });
      const { user } = await api("/api/account/me");
      if (!isAdmin(user)) {
        await api("/api/auth/sign-out", { method: "POST" }).catch(() => {});
        throw new Error("This account does not have admin access.");
      }
      me = user;
      renderShell();
      if (!location.hash || location.hash === "#/") location.hash = "#/dashboard";
      route();
    } catch (err) {
      renderLogin(errorMessage(err));
    }
  });
}

function renderShell() {
  const initials = (me.fullName || me.email || "A")
    .split(/\s+/)
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  root.innerHTML = `
    <div class="admin-shell">
      <aside class="admin-sidebar">
        <div class="admin-brand">
          <img src="../images/brand/kin8ix-logo-dark.png" alt="Kin8ix E-Commerce" />
        </div>
        <nav class="admin-nav">
          <a href="#/dashboard" data-route="dashboard">Dashboard</a>
          <div class="admin-nav-group">Catalog</div>
          <a href="#/products" data-route="products">Products</a>
          <a href="#/categories" data-route="categories">Categories</a>
          <a href="#/brands" data-route="brands">Brands</a>
          <div class="admin-nav-group">Sales</div>
          <a href="#/orders" data-route="orders">Orders</a>
          <a href="#/customers" data-route="customers">Customers</a>
          <a href="#/coupons" data-route="coupons">Coupons</a>
          <a href="#/zones" data-route="zones">Delivery zones</a>
          <div class="admin-nav-group">Content</div>
          <a href="#/banners" data-route="banners">Banners</a>
          <a href="#/pages" data-route="pages">Pages</a>
          <a href="#/faqs" data-route="faqs">FAQs</a>
          <a href="#/sections" data-route="sections">Home sections</a>
          <a href="#/badges" data-route="badges">Trust badges</a>
          <div class="admin-nav-group">Inbox</div>
          <a href="#/messages" data-route="messages">Messages</a>
          <a href="#/newsletter" data-route="newsletter">Newsletter</a>
          <div class="admin-nav-group">System</div>
          <a href="#/settings" data-route="settings">Settings</a>
          <a href="#/activity" data-route="activity">Activity</a>
          <a href="#/deletions" data-route="deletions">Deletion requests</a>
        </nav>
        <div class="admin-sidebar-foot">
          <a href="/" target="_blank" rel="noopener">View store ↗</a>
          <button class="btn btn-ghost btn-sm" type="button" data-logout style="justify-content:flex-start;color:#cbd5e1">Sign out</button>
        </div>
      </aside>
      <main class="admin-main">
        <header class="admin-topbar">
          <h1 data-top-title>Dashboard</h1>
          <div class="spacer"></div>
          <div class="admin-user">
            <span class="avatar">${esc(initials)}</span>
            <span>${esc(me.fullName || me.email)} · ${esc(me.role)}</span>
          </div>
        </header>
        <section class="admin-content" id="admin-view"></section>
      </main>
    </div>`;

  qs("[data-logout]", root).addEventListener("click", async () => {
    try {
      await api("/api/auth/sign-out", { method: "POST" });
    } catch {}
    me = null;
    location.hash = "";
    renderLogin("Signed out.");
  });
}

// --- routing ---------------------------------------------------------------

const ROUTE_LABELS = {
  dashboard: "Dashboard",
  products: "Products",
  product: "Product",
  order: "Order",
  categories: "Categories",
  brands: "Brands",
  orders: "Orders",
  customers: "Customers",
  coupons: "Coupons",
  zones: "Delivery zones",
  banners: "Banners",
  pages: "Pages",
  faqs: "FAQs",
  sections: "Home sections",
  badges: "Trust badges",
  messages: "Messages",
  newsletter: "Newsletter",
  settings: "Settings",
  activity: "Activity",
  deletions: "Deletion requests",
};

function setActive(routeName) {
  const key = routeName === "product-form" ? "products" : routeName;
  for (const a of document.querySelectorAll("[data-route]")) {
    a.classList.toggle("is-active", a.dataset.route === key);
  }
}

function setTitle(text) {
  const el = qs("[data-top-title]");
  if (el) el.textContent = text;
}

const view = () => qs("#admin-view");

function showLoading() {
  view().innerHTML = `<div style="display:grid;place-items:center;padding:80px 0"><div class="spinner"></div></div>`;
}

let currentToken = 0;

async function route() {
  if (!me) return;
  const hash = location.hash.replace(/^#\/?/, "");
  const [name, id] = hash.split("/");
  const page = name || "dashboard";
  setActive(page === "product" ? "products" : page === "order" ? "orders" : page);
  setTitle(ROUTE_LABELS[page] || "Admin");
  const token = ++currentToken;
  window.scrollTo(0, 0);
  showLoading();
  try {
    if (page === "dashboard") await dashboardPage(token);
    else if (page === "products") await productsPage(token);
    else if (page === "product") await productFormPage(token, id);
    else if (page === "orders") await ordersPage(token);
    else if (page === "order") await orderDetailPage(token, id);
    else if (page === "customers") await customersPage(token);
    else if (page === "messages") await messagesPage(token);
    else if (page === "newsletter") await newsletterPage(token);
    else if (page === "settings") await settingsPage(token);
    else if (page === "activity") await activityPage(token);
    else if (page === "deletions") await deletionsPage(token);
    else if (RESOURCES[page]) await resourcePage(token, page);
    else view().innerHTML = `<div class="empty"><h3>Not found</h3><p>This admin page does not exist.</p></div>`;
  } catch (err) {
    if (token !== currentToken) return;
    view().innerHTML = `<div class="alert alert-danger">${esc(errorMessage(err))}</div>
      <button class="btn btn-outline btn-sm" type="button" data-retry>Retry</button>`;
    qs("[data-retry]")?.addEventListener("click", route);
  }
}

// --- shared UI -------------------------------------------------------------

function headHTML(title, description, actions = "") {
  return `<div class="admin-head"><div><h2>${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ""}</div>
    <div class="admin-head-actions">${actions}</div></div>`;
}

function cellHTML(value) {
  return value && value.nodeType ? value.outerHTML : value;
}

function tableHTML(columns, rows, emptyText = "Nothing here yet.") {
  if (!rows.length) {
    return `<div class="admin-table-card"><div class="empty"><h3>${esc(emptyText)}</h3></div></div>`;
  }
  return `<div class="admin-table-card"><div class="table-wrap"><table class="table">
    <thead><tr>${columns.map((c) => `<th${c.align ? ` style="text-align:${c.align}"` : ""}>${esc(c.label)}</th>`).join("")}</tr></thead>
    <tbody>${rows
      .map((row) => `<tr>${columns.map((c) => `<td${c.align ? ` style="text-align:${c.align}"` : ""}>${cellHTML(c.render(row))}</td>`).join("")}</tr>`)
      .join("")}</tbody></table></div></div>`;
}

function pagerHTML(page, limit, total) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return `<div class="admin-pagination"><span>${total} total · page ${page} of ${pages}</span>
    <div style="display:flex;gap:8px">
      <button class="btn btn-outline btn-sm" type="button" data-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>Previous</button>
      <button class="btn btn-outline btn-sm" type="button" data-page="${page + 1}" ${page >= pages ? "disabled" : ""}>Next</button>
    </div></div>`;
}

function closeModal() {
  qs(".modal-backdrop")?.remove();
}

function openModal(title, bodyHTML, onSubmit, { wide = false } = {}) {
  closeModal();
  const wrap = document.createElement("div");
  wrap.className = "modal-backdrop";
  wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true"${wide ? ' style="width:min(780px,100%)"' : ""}>
    <h2>${esc(title)}</h2>
    <form data-modal-form novalidate>${bodyHTML}
      <div class="admin-actions-bar">
        <button class="btn btn-outline" type="button" data-cancel>Cancel</button>
        <button class="btn btn-primary" type="submit">Save</button>
      </div>
    </form></div>`;
  document.body.append(wrap);
  wrap.addEventListener("click", (e) => {
    if (e.target === wrap) closeModal();
  });
  qs("[data-cancel]", wrap).addEventListener("click", closeModal);
  bindUploads(wrap);
  const form = qs("[data-modal-form]", wrap);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form);
    btn.disabled = true;
    btn.textContent = "Saving…";
    try {
      await onSubmit(form);
      closeModal();
    } catch (err) {
      toast(errorMessage(err), "error");
      btn.disabled = false;
      btn.textContent = "Save";
    }
  });
}

// --- field rendering -------------------------------------------------------

function renderField(f, value) {
  const name = esc(f.name);
  const id = `f_${f.name}`;
  const span = f.span2 ? " span-2" : "";
  const hint = f.hint ? `<span class="hint">${esc(f.hint)}</span>` : "";
  let control = "";
  if (f.type === "checkbox") {
    return `<div class="field${span}"><label style="display:flex;gap:8px;align-items:center;text-transform:none;font-size:13.5px;letter-spacing:0">
      <input type="checkbox" name="${name}" id="${id}" ${value ? "checked" : ""} /> ${esc(f.label)}</label>${hint}</div>`;
  }
  if (f.type === "textarea") {
    control = `<textarea class="input" name="${name}" id="${id}" rows="${f.rows || 4}" ${f.required ? "required" : ""}>${esc(value)}</textarea>`;
  } else if (f.type === "select") {
    control = `<select class="select" name="${name}" id="${id}" ${f.required ? "required" : ""}>
      ${f.options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(value ?? "") ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
    </select>`;
  } else if (f.type === "url" && f.folder) {
    control = `<div style="display:flex;gap:8px"><input class="input" type="url" name="${name}" id="${id}" value="${esc(value)}" placeholder="https://…" />
      <button class="btn btn-outline btn-sm" type="button" data-upload-field="${name}" data-folder="${f.folder}">Upload</button></div>`;
  } else {
    const type = f.type === "money" || f.type === "number" ? "number" : f.type === "datetime" ? "datetime-local" : f.type === "url" ? "url" : "text";
    const step = f.type === "money" ? ' step="0.01" min="0" ' : f.type === "number" ? ' step="1" ' : "";
    control = `<input class="input" type="${type}" name="${name}" id="${id}" value="${esc(value)}" ${step} ${f.required ? "required" : ""} placeholder="${esc(f.placeholder || "")}" />`;
  }
  return `<div class="field${span}"><label for="${id}">${esc(f.label)}</label>${control}${hint}</div>`;
}

function renderFields(fields, values = {}) {
  return `<div class="admin-form-grid">${fields
    .map((f) => renderField(f, values[f.name] ?? (f.type === "checkbox" ? false : f.default ?? "")))
    .join("")}</div>`;
}

function formValue(form, f) {
  const el = form.elements[f.name];
  if (!el) return undefined;
  if (f.type === "checkbox") return el.checked;
  const raw = el.value.trim();
  if (f.type === "money") {
    if (raw === "") return f.nullable ? null : 0;
    return Math.round(Number(raw) * 100);
  }
  if (f.type === "number") {
    if (raw === "") return f.nullable ? null : undefined;
    return Number(raw);
  }
  if (f.type === "datetime") return raw ? new Date(raw).toISOString() : null;
  if (f.type === "url" || f.nullable) return raw || null;
  if (f.omitEmpty && raw === "") return undefined;
  return raw;
}

function collect(form, fields) {
  const out = {};
  for (const f of fields) {
    const v = formValue(form, f);
    if (v !== undefined) out[f.name] = v;
  }
  return out;
}

function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// --- uploads ---------------------------------------------------------------

async function compressImage(file) {
  if (file.size < 600 * 1024 || !file.type.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const max = 1800;
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export async function uploadImage(file, folder) {
  return uploadFile(file, folder);
}

function pickFile(onPick) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.addEventListener("change", () => {
    if (input.files?.[0]) onPick(input.files[0]);
  });
  input.click();
}

function bindUploads(scope) {
  for (const btn of scope.querySelectorAll("[data-upload-field]")) {
    btn.addEventListener("click", () => {
      pickFile(async (file) => {
        btn.disabled = true;
        btn.textContent = "…";
        try {
          const compressed = await compressImage(file);
          const { url } = await uploadImage(compressed, btn.dataset.folder);
          const input = qs(`[name="${btn.dataset.uploadField}"]`, scope);
          if (input) input.value = url;
          toast("Image uploaded - click Save to apply", "success");
        } catch (err) {
          toast(errorMessage(err), "error");
        } finally {
          btn.disabled = false;
          btn.textContent = "Upload";
        }
      });
    });
  }
}

// --- generic resources -----------------------------------------------------

function lookupOptions(list, labelKey = "name", valueKey = "id", first = "— None —") {
  return [{ value: "", label: first }, ...list.map((x) => ({ value: x[valueKey], label: x[labelKey] }))];
}

const RESOURCES = {
  categories: {
    title: "Categories",
    description: "Organise the catalog into a browsable tree.",
    endpoint: "/api/admin/categories",
    listKey: "categories",
    columns: [
      { label: "Name", render: (r) => `<span class="cell-strong">${esc(r.name)}</span>` },
      { label: "Slug", render: (r) => `<span class="cell-sub">${esc(r.slug)}</span>` },
      { label: "Parent", render: (r) => esc(cache.categories?.find((c) => c.id === r.parent_id)?.name || "—") },
      { label: "Sort", render: (r) => esc(r.sort_order) },
      { label: "Status", render: (r) => `<span class="badge ${r.is_active ? "badge-success" : "badge-danger"}">${r.is_active ? "Active" : "Hidden"}</span>` },
    ],
    fields: [
      { name: "name", label: "Name", required: true },
      { name: "slug", label: "Slug", omitEmpty: true, hint: "Leave blank to generate" },
      { name: "parentId", label: "Parent category", type: "select", options: () => lookupOptions(cache.categories || []), nullable: true },
      {
        name: "imageUrl",
        label: "Category image",
        type: "url",
        folder: "categories",
        nullable: true,
        hint: "Upload or paste a URL. Shown on the home page category card instead of the letter.",
      },
      { name: "sortOrder", label: "Sort order", type: "number", default: 0 },
      { name: "isActive", label: "Active", type: "checkbox", default: true },
    ],
    values: (r) => ({ name: r.name, slug: r.slug, parentId: r.parent_id || "", imageUrl: r.image_url || "", sortOrder: r.sort_order, isActive: r.is_active }),
  },
  brands: {
    title: "Brands",
    description: "Manufacturers and partners shown across the storefront.",
    endpoint: "/api/admin/brands",
    listKey: "brands",
    columns: [
      {
        label: "Brand",
        render: (r) => `<div style="display:flex;gap:10px;align-items:center">${
          r.logo_url ? `<img class="thumb-sm" src="${esc(r.logo_url)}" alt="" />` : ""
        }<div><div class="cell-strong">${esc(r.name)}</div><div class="cell-sub">${esc(r.slug)}</div></div></div>`,
      },
      { label: "Status", render: (r) => `<span class="badge ${r.is_active ? "badge-success" : "badge-danger"}">${r.is_active ? "Active" : "Hidden"}</span>` },
    ],
    fields: [
      { name: "name", label: "Name", required: true },
      { name: "slug", label: "Slug", omitEmpty: true },
      { name: "logoUrl", label: "Logo", type: "url", folder: "brands", nullable: true },
      { name: "isActive", label: "Active", type: "checkbox", default: true },
    ],
    values: (r) => ({ name: r.name, slug: r.slug, logoUrl: r.logo_url || "", isActive: r.is_active }),
  },
  coupons: {
    title: "Coupons",
    description: "Discount codes applied at checkout.",
    endpoint: "/api/admin/coupons",
    listKey: "coupons",
    columns: [
      { label: "Code", render: (r) => `<span class="cell-strong">${esc(r.code)}</span>` },
      { label: "Type", render: (r) => esc(r.type) },
      { label: "Value", render: (r) => esc(r.type === "percent" ? `${r.value}%` : naira(r.value)) },
      { label: "Min order", render: (r) => esc(naira(r.min_order_kobo)), align: "right" },
      { label: "Usage", render: (r) => esc(`${r.used_count}/${r.usage_limit ?? "∞"}`) },
      { label: "Status", render: (r) => `<span class="badge ${r.is_active ? "badge-success" : "badge-danger"}">${r.is_active ? "Active" : "Off"}</span>` },
    ],
    fields: [
      { name: "code", label: "Code", required: true },
      { name: "type", label: "Type", type: "select", options: [{ value: "percent", label: "Percent" }, { value: "fixed", label: "Fixed amount" }], default: "percent" },
      { name: "value", label: "Value (percent 0–100, or amount in ₦ for fixed)", type: "number", required: true },
      { name: "minOrderKobo", label: "Minimum order (₦)", type: "money", default: 0 },
      { name: "maxDiscountKobo", label: "Max discount (₦)", type: "money", nullable: true },
      { name: "usageLimit", label: "Total usage limit", type: "number", nullable: true },
      { name: "perUserLimit", label: "Per-customer limit", type: "number", default: 1 },
      { name: "startsAt", label: "Starts", type: "datetime" },
      { name: "endsAt", label: "Ends", type: "datetime" },
      { name: "isActive", label: "Active", type: "checkbox", default: true },
    ],
    values: (r) => ({
      code: r.code,
      type: r.type,
      value: r.type === "fixed" ? Number(r.value) / 100 : Number(r.value),
      minOrderKobo: Number(r.min_order_kobo || 0) / 100,
      maxDiscountKobo: r.max_discount_kobo == null ? "" : Number(r.max_discount_kobo) / 100,
      usageLimit: r.usage_limit ?? "",
      perUserLimit: r.per_user_limit,
      startsAt: toLocalInput(r.starts_at),
      endsAt: toLocalInput(r.ends_at),
      isActive: r.is_active,
    }),
    toPayload: (v) => ({ ...v, value: v.type === "fixed" ? Math.round(v.value * 100) : Math.round(v.value) }),
  },
  zones: {
    title: "Delivery zones",
    description: "Fees, timelines and cash-on-delivery per state.",
    endpoint: "/api/admin/delivery-zones",
    listKey: "zones",
    columns: [
      { label: "State", render: (r) => `<span class="cell-strong">${esc(r.state)}</span>` },
      { label: "Fee", render: (r) => esc(naira(r.fee_kobo)), align: "right" },
      { label: "ETA (days)", render: (r) => esc(`${r.estimated_days_min}–${r.estimated_days_max}`) },
      { label: "COD", render: (r) => `<span class="badge ${r.cod_allowed ? "badge-success" : "badge-danger"}">${r.cod_allowed ? "Allowed" : "Blocked"}</span>` },
      { label: "Status", render: (r) => `<span class="badge ${r.is_active ? "badge-success" : "badge-danger"}">${r.is_active ? "Active" : "Off"}</span>` },
    ],
    fields: [
      { name: "state", label: "State", required: true },
      { name: "feeKobo", label: "Delivery fee (₦)", type: "money", default: 0 },
      { name: "estimatedDaysMin", label: "Min days", type: "number", default: 1 },
      { name: "estimatedDaysMax", label: "Max days", type: "number", default: 5 },
      { name: "codAllowed", label: "Cash on delivery", type: "checkbox", default: true },
      { name: "isActive", label: "Active", type: "checkbox", default: true },
    ],
    values: (r) => ({
      state: r.state,
      feeKobo: Number(r.fee_kobo || 0) / 100,
      estimatedDaysMin: r.estimated_days_min,
      estimatedDaysMax: r.estimated_days_max,
      codAllowed: r.cod_allowed,
      isActive: r.is_active,
    }),
  },
  banners: {
    title: "Banners",
    description: "Hero slides shown on the home page.",
    endpoint: "/api/admin/banners",
    listKey: "banners",
    columns: [
      {
        label: "Banner",
        render: (r) => `<div style="display:flex;gap:10px;align-items:center">${
          r.image_desktop_url ? `<img class="thumb-sm" src="${esc(r.image_desktop_url)}" alt="" />` : ""
        }<div><div class="cell-strong">${esc(r.heading || "Untitled")}</div><div class="cell-sub">${esc(r.button_link || "")}</div></div></div>`,
      },
      { label: "Sort", render: (r) => esc(r.sort_order) },
      { label: "Status", render: (r) => `<span class="badge ${r.is_active ? "badge-success" : "badge-danger"}">${r.is_active ? "Active" : "Off"}</span>` },
    ],
    fields: [
      { name: "heading", label: "Heading" },
      { name: "subheading", label: "Subheading" },
      {
        name: "imageDesktopUrl",
        label: "Carousel image (desktop)",
        type: "url",
        folder: "banners",
        nullable: true,
        hint: "Upload or paste a URL for the home page carousel.",
      },
      {
        name: "imageMobileUrl",
        label: "Carousel image (mobile)",
        type: "url",
        folder: "banners",
        nullable: true,
        hint: "Optional smaller image for phones.",
      },
      { name: "buttonText", label: "Button text" },
      { name: "buttonLink", label: "Button link" },
      { name: "sortOrder", label: "Sort order", type: "number", default: 0 },
      { name: "startsAt", label: "Starts", type: "datetime" },
      { name: "endsAt", label: "Ends", type: "datetime" },
      { name: "isActive", label: "Active", type: "checkbox", default: true },
    ],
    values: (r) => ({
      heading: r.heading || "",
      subheading: r.subheading || "",
      imageDesktopUrl: r.image_desktop_url || "",
      imageMobileUrl: r.image_mobile_url || "",
      buttonText: r.button_text || "",
      buttonLink: r.button_link || "",
      sortOrder: r.sort_order,
      startsAt: toLocalInput(r.starts_at),
      endsAt: toLocalInput(r.ends_at),
      isActive: r.is_active,
    }),
  },
  pages: {
    title: "Pages",
    description: "About, policies and other static content.",
    endpoint: "/api/admin/pages",
    listKey: "pages",
    columns: [
      { label: "Title", render: (r) => `<span class="cell-strong">${esc(r.title)}</span>` },
      { label: "Slug", render: (r) => `<span class="cell-sub">${esc(r.slug)}</span>` },
      { label: "Status", render: (r) => `<span class="badge ${r.is_published ? "badge-success" : "badge-warning"}">${r.is_published ? "Published" : "Draft"}</span>` },
    ],
    fields: [
      { name: "title", label: "Title", required: true },
      { name: "slug", label: "Slug", required: true },
      { name: "isPublished", label: "Published", type: "checkbox", default: true },
      { name: "metaTitle", label: "Meta title" },
      { name: "metaDescription", label: "Meta description" },
      { name: "content", label: "Content (HTML)", type: "textarea", rows: 16, span2: true },
    ],
    values: (r) => ({
      title: r.title,
      slug: r.slug,
      isPublished: r.is_published,
      metaTitle: r.meta_title || "",
      metaDescription: r.meta_description || "",
      content: r.content || "",
    }),
  },
  faqs: {
    title: "FAQs",
    description: "Questions shown on the contact page and help sections.",
    endpoint: "/api/admin/faqs",
    listKey: "faqs",
    columns: [
      { label: "Question", render: (r) => `<span class="cell-strong">${esc(r.question)}</span>` },
      { label: "Sort", render: (r) => esc(r.sort_order) },
      { label: "Status", render: (r) => `<span class="badge ${r.is_active ? "badge-success" : "badge-danger"}">${r.is_active ? "Active" : "Hidden"}</span>` },
    ],
    fields: [
      { name: "question", label: "Question", required: true, span2: true },
      { name: "answer", label: "Answer", type: "textarea", rows: 5, required: true, span2: true },
      { name: "sortOrder", label: "Sort order", type: "number", default: 0 },
      { name: "isActive", label: "Active", type: "checkbox", default: true },
    ],
    values: (r) => ({ question: r.question, answer: r.answer, sortOrder: r.sort_order, isActive: r.is_active }),
  },
  sections: {
    title: "Home sections",
    description: "Control which home page sections are visible and their order.",
    endpoint: "/api/admin/home-sections",
    listKey: "sections",
    columns: [
      { label: "Section", render: (r) => `<span class="cell-strong">${esc(r.key || r.title)}</span>` },
      { label: "Title", render: (r) => esc(r.title) },
      { label: "Sort", render: (r) => esc(r.sort_order) },
      { label: "Status", render: (r) => `<span class="badge ${r.is_enabled ? "badge-success" : "badge-danger"}">${r.is_enabled ? "Enabled" : "Hidden"}</span>` },
    ],
    fields: [
      { name: "title", label: "Title" },
      { name: "sortOrder", label: "Sort order", type: "number" },
      { name: "isEnabled", label: "Enabled", type: "checkbox" },
    ],
    values: (r) => ({ title: r.title, sortOrder: r.sort_order, isEnabled: r.is_enabled }),
    allowCreate: false,
    allowDelete: false,
  },
  badges: {
    title: "Trust badges",
    description: "Short reassurances shown beneath the hero.",
    endpoint: "/api/admin/trust-badges",
    listKey: "trustBadges",
    columns: [
      { label: "Icon", render: (r) => esc(r.icon || "—") },
      { label: "Title", render: (r) => `<span class="cell-strong">${esc(r.title)}</span>` },
      { label: "Sort", render: (r) => esc(r.sort_order) },
      { label: "Status", render: (r) => `<span class="badge ${r.is_active ? "badge-success" : "badge-danger"}">${r.is_active ? "Active" : "Hidden"}</span>` },
    ],
    fields: [
      { name: "icon", label: "Icon name", hint: "e.g. truck, shield, refresh" },
      { name: "title", label: "Title", required: true },
      { name: "description", label: "Description", type: "textarea", rows: 2, span2: true },
      { name: "sortOrder", label: "Sort order", type: "number", default: 0 },
      { name: "isActive", label: "Active", type: "checkbox", default: true },
    ],
    values: (r) => ({ icon: r.icon || "", title: r.title, description: r.description || "", sortOrder: r.sort_order, isActive: r.is_active }),
  },
};

const cache = { categories: null, brands: null };

async function loadLookups() {
  const [cats, brands] = await Promise.all([
    cache.categories ? Promise.resolve(cache.categories) : api("/api/admin/categories").then((r) => r.categories),
    cache.brands ? Promise.resolve(cache.brands) : api("/api/admin/brands").then((r) => r.brands),
  ]);
  cache.categories = cats;
  cache.brands = brands;
}

function resourceFields(key, cfg) {
  return cfg.fields.map((f) => (typeof f.options === "function" ? { ...f, options: f.options() } : f));
}

async function resourcePage(token, key) {
  const cfg = RESOURCES[key];
  if (key === "categories") await loadLookups();
  else if (key === "brands" && !cache.brands) cache.brands = (await api("/api/admin/brands")).brands;
  else if (key === "categories" && !cache.categories) cache.categories = (await api("/api/admin/categories")).categories;

  const data = await api(cfg.endpoint);
  if (token !== currentToken) return;
  const rows = data[cfg.listKey] || [];
  const allowCreate = cfg.allowCreate !== false;
  const allowDelete = cfg.allowDelete !== false;

  const columns = [
    ...cfg.columns,
    {
      label: "",
      align: "right",
      render: (r) => `<div class="row-actions">
        <button class="btn btn-outline btn-sm" type="button" data-edit="${r.id}">Edit</button>
        ${allowDelete ? `<button class="btn btn-danger btn-sm" type="button" data-del="${r.id}">Delete</button>` : ""}
      </div>`,
    },
  ];

  view().innerHTML = `${headHTML(
    cfg.title,
    cfg.description,
    allowCreate ? `<button class="btn btn-primary btn-sm" type="button" data-create>New ${cfg.title.replace(/s$/, "")}</button>` : ""
  )}${tableHTML(columns, rows)}`;

  const openForm = (row) => {
    const fields = resourceFields(key, cfg);
    openModal(
      row ? `Edit ${cfg.title.replace(/s$/, "")}` : `New ${cfg.title.replace(/s$/, "")}`,
      renderFields(fields, row ? cfg.values(row) : {}),
      async (form) => {
        let payload = collect(form, fields);
        if (cfg.toPayload) payload = cfg.toPayload(payload, row);
        await api(row ? `${cfg.endpoint}/${row.id}` : cfg.endpoint, {
          method: row ? "PATCH" : "POST",
          body: payload,
        });
        toast("Saved", "success");
        if (key === "categories") cache.categories = null;
        if (key === "brands") cache.brands = null;
        route();
      },
      { wide: key === "pages" }
    );
  };

  qs("[data-create]")?.addEventListener("click", () => openForm(null));
  for (const btn of view().querySelectorAll("[data-edit]")) {
    btn.addEventListener("click", () => openForm(rows.find((r) => r.id === btn.dataset.edit)));
  }
  for (const btn of view().querySelectorAll("[data-del]")) {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this item? This cannot be undone.")) return;
      try {
        await api(`${cfg.endpoint}/${btn.dataset.del}`, { method: "DELETE" });
        toast("Deleted", "success");
        route();
      } catch (err) {
        toast(errorMessage(err), "error");
      }
    });
  }
}

// --- dashboard -------------------------------------------------------------

async function dashboardPage(token) {
  const data = await api("/api/admin/stats");
  if (token !== currentToken) return;
  const cards = [
    { label: "Revenue (paid)", value: naira(data.revenue.totalKobo), meta: `${data.revenue.paidOrders} paid orders` },
    { label: "Orders", value: data.orders.total, meta: `${data.orders.pending_payment} awaiting payment` },
    { label: "Products", value: data.products.total, meta: `${data.products.low_stock} low stock` },
    { label: "Customers", value: data.customers.total, meta: "registered" },
  ];
  view().innerHTML = `
    ${headHTML("Dashboard", "A quick pulse of the store today.")}
    <div class="stat-grid">${cards
      .map((c) => `<div class="stat"><span class="stat-label">${esc(c.label)}</span><span class="stat-value">${esc(c.value)}</span><span class="stat-meta">${esc(c.meta)}</span></div>`)
      .join("")}</div>
    <div class="admin-grid-2">
      <div>
        <div class="admin-section" style="margin-top:0"><h3>Recent orders</h3>
        ${tableHTML(
          [
            { label: "Order", render: (o) => `<a href="#/order/${o.id}"><span class="cell-strong">${esc(o.orderNumber)}</span></a>` },
            { label: "Customer", render: (o) => esc(o.shippingFullName || o.customerEmail || "—") },
            { label: "Total", render: (o) => esc(naira(o.totalKobo)), align: "right" },
            { label: "Status", render: (o) => statusBadge(o.status) },
          ],
          data.recentOrders
        )}</div>
        <div class="admin-section"><h3>Best sellers</h3>
        ${tableHTML(
          [
            { label: "Product", render: (p) => esc(p.name) },
            { label: "Sales", render: (p) => esc(p.salesCount), align: "right" },
            { label: "Price", render: (p) => esc(naira(p.priceKobo)), align: "right" },
          ],
          data.topProducts
        )}</div>
      </div>
      <div class="admin-section" style="margin-top:0"><h3>Low stock</h3>
        ${tableHTML(
          [
            { label: "Product", render: (p) => esc(p.name) },
            { label: "Left", render: (p) => `<span class="badge ${p.stock_quantity === 0 ? "badge-danger" : "badge-warning"}">${esc(p.stock_quantity)}</span>` },
          ],
          data.lowStock,
          "No low-stock products."
        )}
        <div style="margin-top:14px"><a class="btn btn-outline btn-sm btn-block" href="#/products">Manage products</a></div>
      </div>
    </div>`;
}

// --- products --------------------------------------------------------------

async function productsPage(token) {
  await loadLookups();
  let page = 1;
  let q = "";
  let status = "";
  let lowStock = false;

  async function load() {
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (lowStock) params.set("lowStock", "1");
    const data = await api(`/api/admin/products?${params}`);
    if (token !== currentToken) return;
    const cols = [
      {
        label: "Product",
        render: (p) => `<div style="display:flex;gap:10px;align-items:center">${
          p.images?.[0] ? `<img class="thumb-sm" src="${esc(p.images[0].url)}" alt="" />` : `<span class="thumb-sm"></span>`
        }<div><a href="#/product/${p.id}"><span class="cell-strong">${esc(p.name)}</span></a><div class="cell-sub">${esc(p.sku)}</div></div></div>`,
      },
      { label: "Category", render: (p) => esc(p.category?.name || "—") },
      { label: "Price", render: (p) => esc(naira(p.priceKobo)), align: "right" },
      { label: "Stock", render: (p) => `<span class="badge ${p.stockQuantity === 0 ? "badge-danger" : p.stockQuantity <= 5 ? "badge-warning" : "badge-success"}">${esc(p.stockQuantity)}</span>` },
      { label: "Status", render: (p) => `<span class="badge ${p.status === "published" ? "badge-success" : p.status === "draft" ? "badge-warning" : "badge-dark"}">${esc(p.status)}</span>` },
      {
        label: "",
        align: "right",
        render: (p) => `<div class="row-actions"><a class="btn btn-outline btn-sm" href="#/product/${p.id}">Edit</a>
          ${p.status !== "archived" ? `<button class="btn btn-danger btn-sm" type="button" data-archive="${p.id}">Archive</button>` : ""}</div>`,
      },
    ];
    view().innerHTML = `${headHTML("Products", "Create, price and publish catalog items.", `<a class="btn btn-primary btn-sm" href="#/product/new">New product</a>`)}
      <div class="admin-toolbar">
        <input class="input" type="search" placeholder="Search name or SKU…" value="${esc(q)}" data-q />
        <select class="select" data-status>
          <option value="">All statuses</option>
          ${["published", "draft", "archived"].map((s) => `<option value="${s}" ${s === status ? "selected" : ""}>${s}</option>`).join("")}
        </select>
        <label style="display:flex;gap:7px;align-items:center;font-size:13px"><input type="checkbox" data-low ${lowStock ? "checked" : ""} /> Low stock only</label>
      </div>
      <div data-table>${tableHTML(cols, data.products)}${pagerHTML(data.page, data.limit, data.total)}</div>`;
    bindList();
  }

  function bindList() {
    const qInput = qs("[data-q]");
    let timer;
    qInput.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        q = qInput.value.trim();
        page = 1;
        load();
      }, 300);
    });
    qs("[data-status]").addEventListener("change", (e) => {
      status = e.target.value;
      page = 1;
      load();
    });
    qs("[data-low]").addEventListener("change", (e) => {
      lowStock = e.target.checked;
      page = 1;
      load();
    });
    for (const b of view().querySelectorAll("[data-page]")) {
      b.addEventListener("click", () => {
        page = Number(b.dataset.page);
        load();
      });
    }
    for (const b of view().querySelectorAll("[data-archive]")) {
      b.addEventListener("click", async () => {
        if (!confirm("Archive this product? It will be hidden from the storefront.")) return;
        try {
          await api(`/api/admin/products/${b.dataset.archive}/archive`, { method: "POST" });
          toast("Archived", "success");
          load();
        } catch (err) {
          toast(errorMessage(err), "error");
        }
      });
    }
  }

  await load();
}

function repeatersHTML(product = {}) {
  const images = product.images?.length ? product.images : [];
  const specs = product.specs?.length ? product.specs : [];
  const variants = product.variants?.length ? product.variants : [];

  return `
    <div class="admin-section"><h3>Images</h3><div data-images>
      ${images
        .map(
          (img) => `<div class="repeat-row image-row" data-image-row>
            <img src="${esc(img.url)}" alt="" data-image-preview />
            <div class="image-urls">
              <input class="input" data-image-url placeholder="Image URL" value="${esc(img.url)}" />
              <input class="input" data-image-alt placeholder="Alt text" value="${esc(img.altText || "")}" />
            </div>
            <button class="btn btn-danger btn-sm" type="button" data-remove-row>Remove</button>
          </div>`
        )
        .join("")}
    </div>
    <button class="btn btn-outline btn-sm" type="button" data-add-image>Add image</button></div>

    <div class="admin-section"><h3>Specifications</h3><div data-specs>
      ${specs
        .map(
          (s) => `<div class="repeat-row spec-row" data-spec-row>
            <input class="input" data-spec-key placeholder="Key" value="${esc(s.key)}" />
            <input class="input" data-spec-value placeholder="Value" value="${esc(s.value)}" />
            <button class="btn btn-danger btn-sm" type="button" data-remove-row>Remove</button>
          </div>`
        )
        .join("")}
    </div><button class="btn btn-outline btn-sm" type="button" data-add-spec>Add specification</button></div>

    <div class="admin-section"><h3>Variants</h3><div data-variants>
      ${variants
        .map(
          (v) => `<div class="repeat-row" data-variant-row>
            <div class="repeat-head"><span>Variant</span><button class="btn btn-danger btn-sm" type="button" data-remove-row>Remove</button></div>
            <div class="variant-row">
              <input class="input" data-v-name placeholder="Name (e.g. 128GB Black)" value="${esc(v.name)}" />
              <input class="input" data-v-sku placeholder="SKU" value="${esc(v.sku)}" />
              <input class="input" data-v-price type="number" step="0.01" min="0" placeholder="Price ₦ (optional)" value="${v.priceKobo != null ? Number(v.priceKobo) / 100 : ""}" />
              <input class="input" data-v-stock type="number" min="0" placeholder="Stock" value="${esc(v.stockQuantity)}" />
              <input class="input" data-v-image placeholder="Image URL (optional)" value="${esc(v.imageUrl || "")}" />
              <label style="display:flex;gap:6px;align-items:center;font-size:12px"><input type="checkbox" data-v-active ${v.isActive !== false ? "checked" : ""} /> Active</label>
            </div>
          </div>`
        )
        .join("")}
    </div><button class="btn btn-outline btn-sm" type="button" data-add-variant>Add variant</button></div>`;
}

async function productFormPage(token, id) {
  await loadLookups();
  const isNew = !id || id === "new";
  const product = isNew ? {} : (await api(`/api/admin/products/${id}`)).product;
  if (token !== currentToken) return;

  const fields = [
    { name: "name", label: "Product name", required: true },
    { name: "sku", label: "SKU", required: true },
    { name: "slug", label: "Slug", omitEmpty: true, hint: "Auto-generated if blank" },
    { name: "status", label: "Status", type: "select", options: ["draft", "published", "archived"].map((s) => ({ value: s, label: s })), default: "draft" },
    { name: "categoryId", label: "Category", type: "select", options: lookupOptions(cache.categories || []), nullable: true },
    { name: "brandId", label: "Brand", type: "select", options: lookupOptions(cache.brands || []), nullable: true },
    { name: "priceKobo", label: "Price (₦)", type: "money", required: true },
    { name: "compareAtPriceKobo", label: "Compare-at price (₦)", type: "money", nullable: true },
    { name: "costPriceKobo", label: "Cost price (₦)", type: "money", nullable: true },
    { name: "stockQuantity", label: "Stock quantity", type: "number", default: 0 },
    { name: "lowStockThreshold", label: "Low-stock threshold", type: "number", default: 5 },
    { name: "weightGrams", label: "Weight (g)", type: "number", nullable: true },
    { name: "shortDescription", label: "Short description", type: "textarea", rows: 2, span2: true },
    { name: "description", label: "Full description", type: "textarea", rows: 6, span2: true },
    { name: "metaTitle", label: "Meta title" },
    { name: "metaDescription", label: "Meta description" },
    { name: "flashDealEndsAt", label: "Flash deal ends", type: "datetime" },
    { name: "isFeatured", label: "Featured", type: "checkbox" },
    { name: "isNew", label: "New arrival", type: "checkbox" },
    { name: "isFlashDeal", label: "Flash deal", type: "checkbox" },
  ];

  const values = {
    name: product.name || "",
    sku: product.sku || "",
    slug: product.slug || "",
    status: product.status || "draft",
    categoryId: product.category?.id || "",
    brandId: product.brand?.id || "",
    priceKobo: product.priceKobo != null ? Number(product.priceKobo) / 100 : "",
    compareAtPriceKobo: product.compareAtPriceKobo != null ? Number(product.compareAtPriceKobo) / 100 : "",
    costPriceKobo: product.costPriceKobo != null ? Number(product.costPriceKobo) / 100 : "",
    stockQuantity: product.stockQuantity ?? 0,
    lowStockThreshold: product.lowStockThreshold ?? 5,
    weightGrams: product.weightGrams ?? "",
    shortDescription: product.shortDescription || "",
    description: product.description || "",
    metaTitle: product.metaTitle || "",
    metaDescription: product.metaDescription || "",
    flashDealEndsAt: toLocalInput(product.flashDealEndsAt),
    isFeatured: !!product.isFeatured,
    isNew: !!product.isNew,
    isFlashDeal: !!product.isFlashDeal,
  };

  view().innerHTML = `${headHTML(isNew ? "New product" : "Edit product", isNew ? "Add a product to the catalog." : product.name, `<a class="btn btn-outline btn-sm" href="#/products">Back to products</a>`)}
    <form data-product-form class="admin-form-card" novalidate>
      ${renderFields(fields, values)}
      ${repeatersHTML(product)}
      <div class="admin-actions-bar">
        <a class="btn btn-outline" href="#/products">Cancel</a>
        <button class="btn btn-primary" type="submit">${isNew ? "Create product" : "Save changes"}</button>
      </div>
    </form>`;

  const form = qs("[data-product-form]");
  bindUploads(form);
  bindRepeaters(form);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form);
    btn.disabled = true;
    btn.textContent = "Saving…";
    try {
      const payload = collect(form, fields);
      payload.images = [...form.querySelectorAll("[data-image-row]")]
        .map((row) => ({
          url: qs("[data-image-url]", row).value.trim(),
          altText: qs("[data-image-alt]", row).value.trim() || null,
        }))
        .filter((img) => img.url);
      payload.specs = [...form.querySelectorAll("[data-spec-row]")]
        .map((row) => ({
          key: qs("[data-spec-key]", row).value.trim(),
          value: qs("[data-spec-value]", row).value.trim(),
        }))
        .filter((s) => s.key && s.value);
      payload.variants = [...form.querySelectorAll("[data-variant-row]")]
        .map((row) => {
          const price = qs("[data-v-price]", row).value.trim();
          return {
            name: qs("[data-v-name]", row).value.trim(),
            sku: qs("[data-v-sku]", row).value.trim(),
            priceKobo: price === "" ? null : Math.round(Number(price) * 100),
            stockQuantity: Number(qs("[data-v-stock]", row).value || 0),
            imageUrl: qs("[data-v-image]", row).value.trim() || null,
            isActive: qs("[data-v-active]", row).checked,
          };
        })
        .filter((v) => v.name && v.sku);

      const saved = await api(isNew ? "/api/admin/products" : `/api/admin/products/${id}`, {
        method: isNew ? "POST" : "PATCH",
        body: payload,
      });
      toast(isNew ? "Product created" : "Product saved", "success");
      location.hash = `#/product/${saved.product.id}`;
      route();
    } catch (err) {
      toast(errorMessage(err), "error");
      btn.disabled = false;
      btn.textContent = isNew ? "Create product" : "Save changes";
    }
  });
}

function bindRepeaters(form) {
  const images = qs("[data-images]", form);
  const specs = qs("[data-specs]", form);
  const variants = qs("[data-variants]", form);

  qs("[data-add-image]", form).addEventListener("click", () => {
    const row = document.createElement("div");
    row.className = "repeat-row image-row";
    row.dataset.imageRow = "";
    row.innerHTML = `<img alt="" data-image-preview style="visibility:hidden" />
      <div class="image-urls"><input class="input" data-image-url placeholder="Image URL" /><input class="input" data-image-alt placeholder="Alt text" /></div>
      <button class="btn btn-danger btn-sm" type="button" data-remove-row>Remove</button>`;
    images.append(row);
    bindRowUploads(row);
  });

  qs("[data-add-spec]", form).addEventListener("click", () => {
    const row = document.createElement("div");
    row.className = "repeat-row spec-row";
    row.dataset.specRow = "";
    row.innerHTML = `<input class="input" data-spec-key placeholder="Key" /><input class="input" data-spec-value placeholder="Value" />
      <button class="btn btn-danger btn-sm" type="button" data-remove-row>Remove</button>`;
    specs.append(row);
  });

  qs("[data-add-variant]", form).addEventListener("click", () => {
    const row = document.createElement("div");
    row.className = "repeat-row";
    row.dataset.variantRow = "";
    row.innerHTML = `<div class="repeat-head"><span>Variant</span><button class="btn btn-danger btn-sm" type="button" data-remove-row>Remove</button></div>
      <div class="variant-row">
        <input class="input" data-v-name placeholder="Name (e.g. 128GB Black)" />
        <input class="input" data-v-sku placeholder="SKU" />
        <input class="input" data-v-price type="number" step="0.01" min="0" placeholder="Price ₦ (optional)" />
        <input class="input" data-v-stock type="number" min="0" placeholder="Stock" value="0" />
        <input class="input" data-v-image placeholder="Image URL (optional)" />
        <label style="display:flex;gap:6px;align-items:center;font-size:12px"><input type="checkbox" data-v-active checked /> Active</label>
      </div>`;
    variants.append(row);
  });

  form.addEventListener("click", (e) => {
    const remove = e.target.closest("[data-remove-row]");
    if (remove) remove.closest(".repeat-row").remove();
  });

  form.addEventListener("input", (e) => {
    if (e.target.matches("[data-image-url]")) {
      const row = e.target.closest("[data-image-row]");
      const img = qs("[data-image-preview]", row);
      img.src = e.target.value;
      img.style.visibility = e.target.value ? "visible" : "hidden";
    }
  });

  for (const row of form.querySelectorAll("[data-image-row]")) bindRowUploads(row);
}

function bindRowUploads(row) {
  const urlInput = qs("[data-image-url]", row);
  if (!urlInput || qs("[data-row-upload]", row)) return;
  const btn = document.createElement("button");
  btn.className = "btn btn-outline btn-sm";
  btn.type = "button";
  btn.dataset.rowUpload = "";
  btn.textContent = "Upload";
  btn.addEventListener("click", () => {
    pickFile(async (file) => {
      btn.disabled = true;
      btn.textContent = "…";
      try {
        const compressed = await compressImage(file);
        const { url } = await uploadImage(compressed, "products");
        urlInput.value = url;
        const img = qs("[data-image-preview]", row);
        img.src = url;
        img.style.visibility = "visible";
        toast("Image uploaded - click Save to apply", "success");
      } catch (err) {
        toast(errorMessage(err), "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Upload";
      }
    });
  });
  urlInput.parentElement.append(btn);
}

// --- orders ----------------------------------------------------------------

const ORDER_STATUSES = ["pending_payment", "paid", "processing", "shipped", "out_for_delivery", "delivered", "cancelled", "refunded", "failed"];

async function ordersPage(token) {
  let page = 1;
  let status = "";
  let paymentStatus = "";
  let q = "";

  async function load() {
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (status) params.set("status", status);
    if (paymentStatus) params.set("paymentStatus", paymentStatus);
    if (q) params.set("q", q);
    const data = await api(`/api/admin/orders?${params}`);
    if (token !== currentToken) return;
    const cols = [
      { label: "Order", render: (o) => `<a href="#/order/${o.id}"><span class="cell-strong">${esc(o.orderNumber)}</span></a>` },
      {
        label: "Customer",
        render: (o) => `<div><div class="cell-strong">${esc(o.shippingFullName || "—")}</div><div class="cell-sub">${esc(o.customerEmail || "")}</div></div>`,
      },
      { label: "Total", render: (o) => esc(naira(o.totalKobo)), align: "right" },
      { label: "Payment", render: (o) => `<span class="badge ${o.paymentStatus === "paid" ? "badge-success" : o.paymentStatus === "pending" ? "badge-warning" : "badge-danger"}">${esc(o.paymentStatus)}</span>` },
      { label: "Status", render: (o) => statusBadge(o.status) },
      { label: "Placed", render: (o) => esc(formatDate(o.createdAt)) },
      { label: "", align: "right", render: (o) => `<a class="btn btn-outline btn-sm" href="#/order/${o.id}">View</a>` },
    ];
    view().innerHTML = `${headHTML("Orders", "Every order, payment and fulfilment state.")}
      <div class="admin-toolbar">
        <input class="input" type="search" placeholder="Order number, name, email…" value="${esc(q)}" data-q />
        <select class="select" data-status><option value="">All statuses</option>
          ${ORDER_STATUSES.map((s) => `<option value="${s}" ${s === status ? "selected" : ""}>${s}</option>`).join("")}
        </select>
        <select class="select" data-payment><option value="">All payments</option>
          ${["pending", "paid", "failed", "refunded"].map((s) => `<option value="${s}" ${s === paymentStatus ? "selected" : ""}>${s}</option>`).join("")}
        </select>
      </div>
      <div data-table>${tableHTML(cols, data.orders, "No orders match these filters.")}${pagerHTML(data.page, data.limit, data.total)}</div>`;

    let timer;
    qs("[data-q]").addEventListener("input", (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        q = e.target.value.trim();
        page = 1;
        load();
      }, 300);
    });
    qs("[data-status]").addEventListener("change", (e) => {
      status = e.target.value;
      page = 1;
      load();
    });
    qs("[data-payment]").addEventListener("change", (e) => {
      paymentStatus = e.target.value;
      page = 1;
      load();
    });
    for (const b of view().querySelectorAll("[data-page]")) {
      b.addEventListener("click", () => {
        page = Number(b.dataset.page);
        load();
      });
    }
  }

  await load();
}

async function orderDetailPage(token, id) {
  const { order } = await api(`/api/admin/orders/${id}`);
  if (token !== currentToken) return;

  const itemRows = (order.items || []).map(
    (i) => `<tr><td>${esc(i.name)}${i.variantName ? `<div class="cell-sub">${esc(i.variantName)}</div>` : ""}</td>
      <td style="text-align:center">${esc(i.quantity)}</td>
      <td style="text-align:right">${esc(naira(i.unitPriceKobo))}</td>
      <td style="text-align:right">${esc(naira(i.lineTotalKobo))}</td></tr>`
  );

  view().innerHTML = `${headHTML(
    `Order ${order.orderNumber}`,
    `${formatDateTime(order.createdAt)} · ${order.paymentMethod} · ${order.deliveryMethod}`,
    `<a class="btn btn-outline btn-sm" href="#/orders">Back to orders</a>`
  )}
    <div class="admin-detail-grid">
      <div style="display:grid;gap:14px">
        <div class="admin-form-card">
          <h3 style="font-size:14px;margin-bottom:10px">Items</h3>
          <div class="table-wrap"><table class="table"><thead><tr><th>Item</th><th style="text-align:center">Qty</th><th style="text-align:right">Unit</th><th style="text-align:right">Total</th></tr></thead>
          <tbody>${itemRows.join("") || `<tr><td colspan="4">No items</td></tr>`}</tbody></table></div>
          <div class="detail-list" style="margin-top:14px">
            <div class="row"><span>Subtotal</span><span>${esc(naira(order.subtotalKobo))}</span></div>
            ${order.discountKobo ? `<div class="row"><span>Discount ${order.couponCode ? `(${esc(order.couponCode)})` : ""}</span><span>−${esc(naira(order.discountKobo))}</span></div>` : ""}
            <div class="row"><span>Delivery</span><span>${esc(naira(order.deliveryFeeKobo))}</span></div>
            <div class="row"><span>Total</span><span>${esc(naira(order.totalKobo))}</span></div>
          </div>
        </div>
        <div class="admin-form-card">
          <h3 style="font-size:14px;margin-bottom:10px">Shipping</h3>
          <div class="detail-list">
            <div class="row"><span>Name</span><span>${esc(order.shippingFullName || "—")}</span></div>
            <div class="row"><span>Phone</span><span>${esc(order.shippingPhone || "—")}</span></div>
            <div class="row"><span>Address</span><span>${esc(order.shippingStreet || "—")}</span></div>
            <div class="row"><span>City / State</span><span>${esc(`${order.shippingCity || ""}, ${order.shippingState || ""}`)}</span></div>
            <div class="row"><span>Landmark</span><span>${esc(order.shippingLandmark || "—")}</span></div>
            <div class="row"><span>Email</span><span>${esc(order.customerEmail || "—")}</span></div>
          </div>
        </div>
        <div class="admin-form-card">
          <h3 style="font-size:14px;margin-bottom:10px">History</h3>
          <div class="history-list">${(order.history || [])
            .map((h) => `<div class="history-item"><strong>${esc(h.status)}</strong><time>${esc(formatDateTime(h.createdAt))}</time>${h.note ? `<div class="cell-sub">${esc(h.note)}</div>` : ""}</div>`)
            .join("") || `<p class="cell-sub">No history yet.</p>`}</div>
        </div>
      </div>
      <div style="display:grid;gap:14px">
        <div class="admin-form-card">
          <h3 style="font-size:14px;margin-bottom:10px">Payment</h3>
          <div class="detail-list">
            <div class="row"><span>Payment status</span><span><span class="badge ${order.paymentStatus === "paid" ? "badge-success" : "badge-warning"}">${esc(order.paymentStatus)}</span></span></div>
            <div class="row"><span>Method</span><span>${esc(order.paymentMethod)}</span></div>
            <div class="row"><span>Order status</span><span>${statusBadge(order.status).outerHTML}</span></div>
          </div>
          ${order.paymentStatus !== "paid" ? `<button class="btn btn-success btn-sm btn-block" style="margin-top:12px" type="button" data-mark-paid>Mark as paid</button>` : ""}
          <div style="margin-top:14px">
            <label style="font-size:12px;font-weight:600">Update status</label>
            <select class="select" data-new-status style="margin-top:4px">
              ${ORDER_STATUSES.map((s) => `<option value="${s}" ${s === order.status ? "selected" : ""}>${s}</option>`).join("")}
            </select>
            <input class="input" data-status-note placeholder="Note (optional)" style="margin-top:8px" />
            <label style="display:flex;gap:7px;align-items:center;font-size:12.5px;margin-top:8px"><input type="checkbox" data-notify checked /> Email the customer</label>
            <button class="btn btn-primary btn-sm btn-block" style="margin-top:10px" type="button" data-save-status>Save status</button>
          </div>
        </div>
        <div class="admin-form-card">
          <h3 style="font-size:14px;margin-bottom:10px">Internal notes</h3>
          <textarea class="input" rows="5" data-internal-notes>${esc(order.internalNotes || "")}</textarea>
          <button class="btn btn-outline btn-sm btn-block" style="margin-top:10px" type="button" data-save-note>Save note</button>
        </div>
      </div>
    </div>`;

  const reload = () => route();

  qs("[data-save-status]")?.addEventListener("click", async () => {
    try {
      await api(`/api/admin/orders/${id}/status`, {
        method: "PATCH",
        body: {
          status: qs("[data-new-status]").value,
          note: qs("[data-status-note]").value.trim(),
          notify: qs("[data-notify]").checked,
        },
      });
      toast("Status updated", "success");
      reload();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  });

  qs("[data-save-note]")?.addEventListener("click", async () => {
    try {
      await api(`/api/admin/orders/${id}/note`, { method: "PATCH", body: { note: qs("[data-internal-notes]").value } });
      toast("Note saved", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  });

  qs("[data-mark-paid]")?.addEventListener("click", async () => {
    if (!confirm("Mark this order as paid manually?")) return;
    try {
      await api(`/api/admin/orders/${id}/mark-paid`, { method: "POST" });
      toast("Marked as paid", "success");
      reload();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  });
}

// --- customers -------------------------------------------------------------

async function customersPage(token) {
  let page = 1;
  let q = "";

  async function load() {
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (q) params.set("q", q);
    const data = await api(`/api/admin/customers?${params}`);
    if (token !== currentToken) return;
    const cols = [
      {
        label: "Customer",
        render: (c) => `<div><div class="cell-strong">${esc(c.fullName || "—")}</div><div class="cell-sub">${esc(c.email)}</div></div>`,
      },
      { label: "Phone", render: (c) => esc(c.phone || "—") },
      { label: "Role", render: (c) => `<span class="badge ${c.role === "customer" ? "badge-dark" : "badge-gold"}">${esc(c.role)}</span>` },
      { label: "Orders", render: (c) => esc(c.orderCount), align: "right" },
      { label: "Spent", render: (c) => esc(naira(c.totalSpentKobo)), align: "right" },
      { label: "Status", render: (c) => `<span class="badge ${c.isDisabled ? "badge-danger" : "badge-success"}">${c.isDisabled ? "Disabled" : "Active"}</span>` },
      { label: "", align: "right", render: (c) => `<button class="btn btn-outline btn-sm" type="button" data-edit-customer="${c.id}">Edit</button>` },
    ];
    view().innerHTML = `${headHTML("Customers", "Registered shoppers and account status.")}
      <div class="admin-toolbar"><input class="input" type="search" placeholder="Name, email or phone…" value="${esc(q)}" data-q /></div>
      <div data-table>${tableHTML(cols, data.customers, "No customers found.")}${pagerHTML(data.page, data.limit, data.total)}</div>`;

    let timer;
    qs("[data-q]").addEventListener("input", (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        q = e.target.value.trim();
        page = 1;
        load();
      }, 300);
    });
    for (const b of view().querySelectorAll("[data-page]")) {
      b.addEventListener("click", () => {
        page = Number(b.dataset.page);
        load();
      });
    }
    for (const b of view().querySelectorAll("[data-edit-customer]")) {
      b.addEventListener("click", () => {
        const c = data.customers.find((x) => x.id === b.dataset.editCustomer);
        const roleField =
          me.role === "super_admin"
            ? `<div class="field"><label>Role</label><select class="select" name="role">
                ${["customer", "admin", "super_admin"].map((r) => `<option value="${r}" ${r === c.role ? "selected" : ""}>${r}</option>`).join("")}
              </select></div>`
            : "";
        openModal(
          "Edit customer",
          `<div class="admin-form-grid">
            <div class="field"><label>Name</label><input class="input" value="${esc(c.fullName || "")}" disabled /></div>
            <div class="field"><label>Email</label><input class="input" value="${esc(c.email)}" disabled /></div>
            ${roleField}
            <div class="field" style="padding-top:24px"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="isDisabled" ${c.isDisabled ? "checked" : ""} /> Disable account</label></div>
          </div>`,
          async (form) => {
            const body = { isDisabled: form.elements.isDisabled.checked };
            if (me.role === "super_admin") body.role = form.elements.role.value;
            await api(`/api/admin/customers/${c.id}`, { method: "PATCH", body });
            toast("Customer updated", "success");
            load();
          }
        );
      });
    }
  }

  await load();
}

// --- messages / newsletter / activity / deletions --------------------------

async function messagesPage(token) {
  let page = 1;
  async function load() {
    const data = await api(`/api/admin/messages?page=${page}&limit=20`);
    if (token !== currentToken) return;
    const cols = [
      { label: "", render: (m) => (m.is_read ? "" : `<span class="unread-dot" title="Unread"></span>`) },
      { label: "From", render: (m) => `<div class="cell-strong">${esc(m.name)}</div><div class="cell-sub">${esc(m.email)}</div>` },
      { label: "Subject", render: (m) => esc(m.subject || "—") },
      { label: "Received", render: (m) => esc(formatDateTime(m.created_at)) },
      {
        label: "",
        align: "right",
        render: (m) => `<div class="row-actions"><button class="btn btn-outline btn-sm" type="button" data-view="${m.id}">View</button>
          <button class="btn btn-danger btn-sm" type="button" data-del="${m.id}">Delete</button></div>`,
      },
    ];
    view().innerHTML = `${headHTML("Messages", "Contact form submissions.")}
      <div>${tableHTML(cols, data.messages, "No messages.")}${pagerHTML(data.page, data.limit, data.total)}</div>`;
    for (const b of view().querySelectorAll("[data-page]")) {
      b.addEventListener("click", () => {
        page = Number(b.dataset.page);
        load();
      });
    }
    for (const b of view().querySelectorAll("[data-view]")) {
      b.addEventListener("click", async () => {
        const m = data.messages.find((x) => x.id === b.dataset.view);
        if (!m.is_read) {
          api(`/api/admin/messages/${m.id}/read`, { method: "PATCH" }).catch(() => {});
        }
        openModal(
          m.subject || "Message",
          `<div class="detail-list">
            <div class="row"><span>From</span><span>${esc(m.name)}</span></div>
            <div class="row"><span>Email</span><span><a href="mailto:${esc(m.email)}">${esc(m.email)}</a></span></div>
            <div class="row"><span>Phone</span><span>${esc(m.phone || "—")}</span></div>
            <div class="row"><span>Received</span><span>${esc(formatDateTime(m.created_at))}</span></div>
          </div>
          <div style="white-space:pre-wrap;margin-top:14px;font-size:13.5px">${esc(m.message)}</div>`,
          async () => {},
          { wide: true }
        );
        load();
      });
    }
    for (const b of view().querySelectorAll("[data-del]")) {
      b.addEventListener("click", async () => {
        if (!confirm("Delete this message?")) return;
        try {
          await api(`/api/admin/messages/${b.dataset.del}`, { method: "DELETE" });
          toast("Deleted", "success");
          load();
        } catch (err) {
          toast(errorMessage(err), "error");
        }
      });
    }
  }
  await load();
}

async function newsletterPage(token) {
  let page = 1;
  async function load() {
    const data = await api(`/api/admin/newsletter?page=${page}&limit=20`);
    if (token !== currentToken) return;
    view().innerHTML = `${headHTML("Newsletter", "Email subscribers collected from the storefront.")}
      <div>${tableHTML(
        [
          { label: "Email", render: (s) => esc(s.email) },
          { label: "Subscribed", render: (s) => esc(formatDateTime(s.created_at)) },
          { label: "", align: "right", render: (s) => `<button class="btn btn-danger btn-sm" type="button" data-del="${s.id}">Remove</button>` },
        ],
        data.subscribers,
        "No subscribers yet."
      )}${pagerHTML(data.page, data.limit, data.total)}</div>`;
    for (const b of view().querySelectorAll("[data-page]")) {
      b.addEventListener("click", () => {
        page = Number(b.dataset.page);
        load();
      });
    }
    for (const b of view().querySelectorAll("[data-del]")) {
      b.addEventListener("click", async () => {
        if (!confirm("Remove this subscriber?")) return;
        try {
          await api(`/api/admin/newsletter/${b.dataset.del}`, { method: "DELETE" });
          toast("Removed", "success");
          load();
        } catch (err) {
          toast(errorMessage(err), "error");
        }
      });
    }
  }
  await load();
}

async function activityPage(token) {
  let page = 1;
  async function load() {
    const data = await api(`/api/admin/activity?page=${page}&limit=30`);
    if (token !== currentToken) return;
    view().innerHTML = `${headHTML("Activity", "Administrative audit trail.")}
      <div>${tableHTML(
        [
          { label: "Action", render: (a) => `<span class="cell-strong">${esc(a.action)}</span>` },
          { label: "Entity", render: (a) => esc(`${a.entity || ""} ${a.entity_id ? a.entity_id.slice(0, 8) : ""}`) },
          { label: "Summary", render: (a) => esc(a.summary || "—") },
          { label: "When", render: (a) => esc(formatDateTime(a.created_at)) },
        ],
        data.activity,
        "No activity yet."
      )}${pagerHTML(data.page, data.limit, data.total)}</div>`;
    for (const b of view().querySelectorAll("[data-page]")) {
      b.addEventListener("click", () => {
        page = Number(b.dataset.page);
        load();
      });
    }
  }
  await load();
}

async function deletionsPage(token) {
  let page = 1;
  async function load() {
    const data = await api(`/api/admin/deletion-requests?page=${page}&limit=20`);
    if (token !== currentToken) return;
    view().innerHTML = `${headHTML("Deletion requests", "Account erasure requests awaiting review.")}
      <div>${tableHTML(
        [
          { label: "Customer", render: (r) => `<div class="cell-strong">${esc(r.full_name || "—")}</div><div class="cell-sub">${esc(r.email)}</div>` },
          { label: "Note", render: (r) => esc(r.note || "—") },
          { label: "Status", render: (r) => `<span class="badge ${r.status === "open" ? "badge-warning" : "badge-success"}">${esc(r.status)}</span>` },
          { label: "Requested", render: (r) => esc(formatDateTime(r.created_at)) },
          {
            label: "",
            align: "right",
            render: (r) => `<button class="btn btn-outline btn-sm" type="button" data-toggle="${r.id}" data-status="${r.status}">
              ${r.status === "open" ? "Mark done" : "Reopen"}</button>`,
          },
        ],
        data.requests,
        "No deletion requests."
      )}${pagerHTML(data.page, data.limit, data.total)}</div>`;
    for (const b of view().querySelectorAll("[data-page]")) {
      b.addEventListener("click", () => {
        page = Number(b.dataset.page);
        load();
      });
    }
    for (const b of view().querySelectorAll("[data-toggle]")) {
      b.addEventListener("click", async () => {
        try {
          await api(`/api/admin/deletion-requests/${b.dataset.toggle}`, {
            method: "PATCH",
            body: { status: b.dataset.status === "open" ? "done" : "open" },
          });
          toast("Updated", "success");
          load();
        } catch (err) {
          toast(errorMessage(err), "error");
        }
      });
    }
  }
  await load();
}

// --- settings --------------------------------------------------------------

function settingInput(path, value) {
  const id = `s_${path.replace(/\W/g, "_")}`;
  if (typeof value === "boolean") {
    return `<div class="field"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-setting="${esc(path)}" id="${id}" ${value ? "checked" : ""} /> ${esc(path.split(".").pop())}</label></div>`;
  }
  if (typeof value === "number") {
    return `<div class="field"><label for="${id}">${esc(path.split(".").pop())}</label><input class="input" id="${id}" type="number" step="any" data-setting="${esc(path)}" value="${esc(value)}" /></div>`;
  }
  if (value && typeof value === "object") {
    return `<div class="field span-2"><label for="${id}">${esc(path.split(".").pop())} (JSON)</label>
      <textarea class="input json-box" id="${id}" data-setting="${esc(path)}" data-json="1">${esc(JSON.stringify(value, null, 2))}</textarea></div>`;
  }
  const multiline = typeof value === "string" && value.length > 90;
  return `<div class="field${multiline ? " span-2" : ""}"><label for="${id}">${esc(path.split(".").pop())}</label>
    ${multiline
      ? `<textarea class="input" id="${id}" rows="3" data-setting="${esc(path)}">${esc(value ?? "")}</textarea>`
      : `<input class="input" id="${id}" data-setting="${esc(path)}" value="${esc(value ?? "")}" />`}</div>`;
}

function flattenSettings(obj, prefix = "", out = []) {
  for (const [k, v] of Object.entries(obj || {})) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flattenSettings(v, path, out);
    else out.push([path, v]);
  }
  return out;
}

async function settingsPage(token) {
  const data = await api("/api/admin/settings");
  if (token !== currentToken) return;
  const superAdmin = me.role === "super_admin";
  const groups = Object.entries(data.public || {}).map(([key, group]) => {
    const flat = flattenSettings({ [key]: group }, "");
    return `<div class="settings-group"><h3>${esc(key)}</h3>
      <div class="admin-form-grid">${flat.map(([path, value]) => settingInput(path, value)).join("")}</div></div>`;
  });

  view().innerHTML = `${headHTML(
    "Settings",
    superAdmin ? "Public storefront settings and private notes." : "You need a super admin account to change settings."
  )}
    ${!superAdmin ? `<div class="alert alert-info admin-alert">Settings are read-only for your role.</div>` : ""}
    <form data-settings-form>
      ${groups.join("")}
      <div class="settings-group"><h3>private</h3>
        <div class="field"><label>Private settings (JSON)</label>
          <textarea class="input json-box" data-private-json>${esc(JSON.stringify(data.private || {}, null, 2))}</textarea></div>
      </div>
      <div class="admin-actions-bar"><button class="btn btn-primary" type="submit" ${superAdmin ? "" : "disabled"}>Save settings</button></div>
    </form>`;

  const form = qs("[data-settings-form]");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!superAdmin) return;
    const btn = qs('button[type="submit"]', form);
    btn.disabled = true;
    btn.textContent = "Saving…";
    try {
      const nextPublic = structuredClone(data.public || {});
      for (const input of form.querySelectorAll("[data-setting]")) {
        const path = input.dataset.setting.split(".");
        let value;
        if (input.type === "checkbox") value = input.checked;
        else if (input.dataset.json) value = JSON.parse(input.value || "null");
        else if (input.type === "number") value = Number(input.value);
        else value = input.value;
        let cursor = nextPublic;
        for (let i = 0; i < path.length - 1; i += 1) cursor = cursor[path[i]];
        cursor[path[path.length - 1]] = value;
      }
      const privateSettings = JSON.parse(qs("[data-private-json]", form).value || "{}");
      const saved = await api("/api/admin/settings", { method: "PATCH", body: { public: nextPublic, private: privateSettings } });
      toast("Settings saved", "success");
      data.public = saved.public;
      data.private = saved.private;
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Save settings";
    }
  });
}

// --- boot ------------------------------------------------------------------

async function boot() {
  loadSettings().catch(() => {});
  try {
    const { user } = await api("/api/account/me");
    if (!isAdmin(user)) throw new Error("not admin");
    me = user;
    renderShell();
    if (!location.hash) location.hash = "#/dashboard";
    route();
  } catch {
    renderLogin();
  }
  if (!routed) {
    routed = true;
    window.addEventListener("hashchange", route);
  }
}

boot();

