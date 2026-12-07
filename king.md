# Kin8ix E-Commerce — Project Context & Build Log

> **This is the single source of truth for the project.** Any coding agent or developer must read this file before touching code and update it after every change. It explains what the project is, the rules, the architecture, exactly what has been built, and what remains.

---

## RULES (BINDING — DO NOT BREAK)

**RULE 1 — NO IMPLEMENTATION WITHOUT CONSENT.**
Do not write, edit, delete, or scaffold any code without the user's explicit consent for that specific work. Propose first, wait for approval, then build.

**RULE 2 — MINIMAL COMMENTS.**
Do not flood the codebase with comments. Comments must be sparing and only where logic is genuinely non-obvious. No comment after every code block. Keep comments to ~2 words where a comment is warranted.

**RULE 3 — UPDATE THIS FILE AFTER EVERY CHANGE.**
After every single change to the codebase, update `king.md`: record what changed, why, and preserve enough context that another agent can understand the full project and continue exactly where work stopped.

**RULE 4 — DO NOT ASSUME. ASK FOR CLARIFICATION.**
If anything is ambiguous or uncertain, stop and ask the user. Never guess, never silently decide. If a decision is unavoidable, record the question in this file under "Open Questions" and wait.

---

## 1. WHAT THIS PROJECT IS

A full e-commerce website for **Kin8ix E-Commerce**, a Nigerian consumer-gadget retailer (phones, tablets, laptops, gaming consoles, games, audio, wearables, accessories, cameras, smart home). Built as a sales demo that can go live with minimal rework.

**Source requirements:** `C:\Users\DELL\Downloads\King PRD.md` (PRD v2.1, "MVP, Neon + Vercel edition, zero-cost stack"). The PRD is the authority for all features. This file tracks our build against it.

- Market: Nigeria. Currency: NGN (₦), stored as integer **kobo** in `bigint`.
- Audience for code: a beginner developer must be able to run and deploy it.
- Must run at **zero monthly cost** on free tiers.
- Demo must look premium and polished.

---

## 2. MANDATED STACK (from PRD — do not deviate without consent)

| Layer | Choice |
|---|---|
| Frontend | Plain HTML, CSS, vanilla JS (ES modules). **No** React/Vue/Angular/Tailwind/bundler. |
| Frontend host | Vercel (Hobby) with `vercel.json` rewrite of `/api/*` to the API + security headers |
| Backend | Node.js 20+ + Express 4 (ES modules) |
| Database | Neon Postgres (pooled connection, `pg` Pool) |
| Auth | Better Auth (email/password, email verification, password reset, DB sessions, httpOnly cookies) |
| Images | Cloudinary (signed direct uploads from admin) |
| Payments | Paystack (+ optional Pay on Delivery) |
| Email | Resend |
| Cron | GitHub Actions calling `POST /api/internal/expire-orders` with `x-cron-secret` |
| Keep-alive | UptimeRobot → `GET /api/health` |

**Backend libs approved:** express, pg, better-auth, zod, helmet, cors, express-rate-limit, cloudinary, resend, sanitize-html, pino, dotenv, compression, uuid. Anything else = ask first.

**Hard rules:** browser never touches DB; all prices/totals/stock/permissions/payment verification server-side; no secrets in frontend or git; parameterized SQL only.

---

## 3. ARCHITECTURE

```
Browser (relative /api calls)
  -> Vercel static + /api/* rewrite
    -> Express API (Render)
       -> Better Auth /api/auth/*  -> Neon
       -> REST /api/*              -> Neon (pg Pool, transactions)
       -> Cloudinary (signed uploads)
       -> Paystack (init, webhook, verify)
       -> Resend (email)
Cron (GitHub Actions) -> POST /api/internal/expire-orders
UptimeRobot -> GET /api/health
```

- Same-origin API via Vercel **rewrite** (not redirect) so cookies work (Safari).
- Every route declares access: `public`, `requireAuth`, `requireAdmin`, `requireSuperAdmin`. Default deny.
- Order totals computed in a DB transaction; payment status only via verified webhook or admin COD action.
- Admin UI is convenience only; API is the real gatekeeper.

---

## 4. REPOSITORY STRUCTURE (target)

```
KING/ (repo root = C:\Users\DELL\Desktop\KING)
  king.md                     <- THIS FILE
  README.md  DECISIONS.md  TESTING.md  .gitignore
  .github/workflows/expire-orders.yml
  backend/
    package.json  .env.example
    src/
      server.js
      config/   env.js db.js auth.js cloudinary.js paystack.js resend.js
      middleware/ auth.js csrf.js rateLimits.js validate.js errorHandler.js
      routes/   public/ customer/ admin/ internal/ webhooks/ index.js
      services/ orders.js payments.js emails.js coupons.js settings.js activity.js uploads.js ...
      validators/
      utils/    logger.js errors.js money.js orderNumber.js sanitize.js turnstile.js
    migrations/ 001_auth.sql 002_schema.sql 003_indexes_triggers.sql 004_seed.sql
    scripts/    migrate.js create-super-admin.js generate-sitemap.js
  (static site at repo root)
    index.html shop.html product.html cart.html checkout.html order-success.html
    login.html register.html forgot-password.html reset-password.html verify-email.html
    account.html track-order.html contact.html page.html 404.html
    robots.txt sitemap.xml vercel.json
    admin/ (index, orders, order-detail, products, product-edit, categories, brands,
            inventory, customers, coupons, delivery-zones, banners, pages, messages,
            settings, admins, activity-log).html
    css/ variables.css base.css components.css layout.css admin.css pages/*
    js/  api.js
      utils/ format.js dom.js validators.js toast.js router.js
      services/ auth.js products.js cart.js orders.js settings.js wishlist.js addresses.js
      components/ header.js footer.js productCard.js modal.js pagination.js
      pages/ home.js shop.js product.js cart.js checkout.js account.js ...
      admin/ guard.js dashboard.js products.js orders.js settings.js ...
    assets/
```

---

## 5. DATA MODEL (PRD §10)

**Money = integer kobo in `bigint`.** UUID PKs (`gen_random_uuid()`), `created_at`/`updated_at` with trigger.

**Better Auth tables** (`user`, `session`, `account`, `verification`) are text-id, camelCase columns (Better Auth default), created in `001_auth.sql`.

**App tables:** `profiles`, `addresses`, `categories`, `brands`, `products`, `product_images`, `product_specs`, `product_variants`, `cart_items`, `wishlist_items`, `delivery_zones`, `coupons`, `coupon_redemptions`, `orders`, `order_items`, `order_status_history`, `payments`, `stock_adjustments`, `banners`, `home_sections`, `trust_badges`, `pages`, `faqs`, `contact_messages`, `newsletter_subscribers`, `account_deletion_requests`, `site_settings` (single row id=1 with `public`/`private` jsonb), `activity_log`.

Key rules:
- `products.cost_price_kobo` is admin-only, never in public responses.
- Coupon `type` percent|fixed; **fixed `value` is stored in kobo** (decision recorded below).
- Order number format `KNG-YYMMDD-XXXXX`.
- Order statuses: `pending_payment > paid > processing > shipped > out_for_delivery > delivered`; terminal `cancelled`, `refunded`, `failed`.
- COD orders start `processing` with `payment_status='unpaid'`.
- Stock decremented with `SELECT ... FOR UPDATE` (sorted by id) inside the order tx; restored on cancel/fail/expiry.
- 36 states + FCT pre-seeded in `delivery_zones`.

---

## 6. API SURFACE (PRD §11)

Responses: `{ data }` on success, `{ error: { code, message } }` on failure. Status codes: 400/401/403/404/409/429/500. No stack traces/SQL leakage.

- **Public:** health, settings/public, categories, brands, products (+ filters/pagination), products/:slug, related, banners, home-sections, trust-badges, pages/:slug, faqs, delivery-zones, contact, newsletter, orders/track, webhooks/paystack, /api/auth/*.
- **Customer (requireAuth):** me (GET/PATCH), addresses CRUD, cart GET/PUT/DELETE, wishlist, delete-request, coupons/validate, orders POST/GET/GET:id/cancel, payments/paystack/init.
- **Admin (requireAdmin):** dashboard, products (+images/specs/variants/duplicate/bulk), categories, brands, inventory, orders (+status/mark-paid/note/export.csv), customers, coupons, delivery-zones, banners, home-sections, trust-badges, pages, faqs, messages, settings, uploads/sign, activity-log. **Super admin:** admins list/patch.
- **Internal:** POST /api/internal/expire-orders (`x-cron-secret`).

---

## 7. SECURITY REQUIREMENTS (PRD §12 — non-negotiable)

- Better Auth; email verification before checkout/admin; httpOnly Secure SameSite=Lax cookies; DB sessions.
- Role read from `profiles` on every request; never from client/unsigned cookie.
- Owner condition in SQL on all user-owned reads/writes (IDOR).
- Disabled users blocked everywhere.
- HTTPS + HSTS; Neon sslmode=require.
- Helmet, `x-powered-by` off, compression.
- CSP/headers in `vercel.json` for frontend; strict CSP (no inline scripts/handlers).
- XSS: no `innerHTML` with untrusted data; rich text sanitized server-side (`sanitize-html`) then inserted only into designated containers; escape email values.
- CSRF: SameSite=Lax + Origin/Referer check + `X-Requested-With: fetch` on state-changing requests (webhook/cron exempt).
- CORS: explicit allowlist, credentials only for site origin, never wildcard.
- SQL injection: parameterized only; escape `%`/`_` for ILIKE; whitelist sort/columns.
- zod validation on every route, `.strict()`, length/enum/UUID/NG phone limits; JSON body ≤ ~100 KB.
- Rate limits: global 300/15min; auth 10/15min; contact/newsletter/track/payments stricter.
- Turnstile CAPTCHA server-verified on register/login-after-failures/contact/newsletter/track.
- Signed Cloudinary uploads only (admin, formats jpg/png/webp, size enforced); validate URLs; delete assets on removal; no SVG.
- Paystack webhook: raw body, HMAC SHA512 constant-time, re-verify via API, check amount/currency, idempotent. Never store card data.
- Secrets only in backend env; `.env` gitignored; `.env.example` has no real values.
- Central error handler, generic prod messages.
- Open-redirect: `next`/`return` must be a single-leading-slash same-site path.
- Admin: noindex, 30-min idle timeout, role check on load + every API call, confirm destructive actions, activity log.

---

## 8. ZERO-COST / COLD START (PRD §4.2–4.3)

- `apiFetch()`: 30s timeout, "Waking up the store…" after 4s, auto-retry once on network/502/503/504.
- `GET /api/health` runs `SELECT 1`.
- PG `connectionTimeoutMillis` ≥ 15s and single retry of first connection.
- No reliance on in-process timers for correctness (lazy + cron expiry).

---

## 9. DESIGN SYSTEM (PRD §13)

- Palette (default, editable): navy `#0B1220`, gold `#D4A017`, white `#FFFFFF`, light gray `#F4F6F8`, success green, danger red — all CSS custom properties in `:root`.
- Mobile-first from 360px; breakpoints 480/768/1024/1280; touch targets ≥44px.
- One sans-serif family (Inter/Poppins), body ≥16px.
- Components: buttons (primary/secondary/ghost/danger), inputs+validation, product card, badges, modals, toasts, skeletons, breadcrumbs, pagination, tabs, accordion, drawer.
- Accessibility WCAG 2.1 AA: semantic HTML, labels, alt text, focus, keyboard, focus trap, Escape, `aria-live`, `prefers-reduced-motion`.
- Feedback: skeletons, button spinners/disable, toasts, inline errors, waking-up message.

---

## 10. BUILD PHASES (PRD §19)

1. **Foundation:** repo, design system, migrations 001–003, Express + security, env validation, Better Auth, profiles hook, auth pages, apiFetch, settings endpoint, header/footer. *Exit: register/verify/login/logout, role middleware tested, responsive layout.*
2. **Catalog:** seed data, public catalog endpoints, home, shop (filters/search), product detail + variants, wishlist.
3. **Cart/Checkout/Orders:** guest+user cart, addresses, order tx, delivery zones, coupons, COD, account orders, tracking, expiry endpoint + workflow.
4. **Payments/Emails:** Paystack init + webhook, Resend emails, status emails.
5. **Admin Panel:** guard/layout, dashboard, products+Cloudinary, categories, brands, inventory, orders, customers, coupons, zones, banners, pages, messages, settings, admins, activity log.
6. **Hardening/Launch:** CSP/headers, sanitization audit, CAPTCHA, rate limits, SEO files, perf, a11y, tests, docs, zip.

---

## 11. CURRENT STATE — WHAT HAS BEEN BUILT (chronological log)

### 2026-12-05 — Session 1

**Status:** Backend foundation + services partially written. No routes, no migrations, no frontend yet. **Not run/installed/tested** (no DB/services configured). All work below was done BEFORE the rules in this file were introduced; treat it as provisional and subject to user review/consent before extending.

**Files created (root):**
- `.gitignore` — ignores node_modules, `.env`, logs, coverage, editor files; keeps `.env.example`.
- `.github/workflows/expire-orders.yml` — every 10 min POST `/api/internal/expire-orders` with `x-cron-secret` from repo secrets `CRON_SECRET`, base from `API_BASE_URL`; skips if unset; also `workflow_dispatch`.

**Files created (backend):**
- `backend/package.json` — ESM, Node ≥20, pinned deps (express 4.21.2, pg 8.13.1, better-auth 1.2.7, zod 3.24.1, helmet 8, express-rate-limit 7.4.1, cloudinary 2.5.1, resend 4.0.1, sanitize-html 2.14.0, pino 9.5, pino-http, dotenv, compression, uuid). Scripts: start/dev/migrate/create-super-admin/generate-sitemap/test/audit.
- `backend/.env.example` — all env vars from PRD §16 + optional `TURNSTILE_VERIFY_URL`; no real secrets.
- `src/config/env.js` — zod-validated env; crashes with value-free message on missing/invalid; exports `env`, `isProd`, `siteOrigin` (normalized, no trailing slash).
- `src/config/db.js` — pg Pool (connectionTimeoutMillis 15s, idleTimeout 30s, max 10, SSL in prod), `query`, `ensureConnection` (retries once), `withTransaction(fn)` (BEGIN/COMMIT/ROLLBACK/release), `closePool`.
- `src/config/auth.js` — `betterAuth` with pg Pool; baseURL=siteOrigin, basePath `/api/auth`, trustedOrigins; 7-day session, updateAge 1 day; secure cookies in prod, httpOnly, SameSite lax; email/password enabled, min 8, require verification, `autoSignIn:false`; reset + verify emails delegated to `services/emails.js`; reset token 1h; `databaseHooks.user.create.after` inserts `profiles` row (customer); DB rate-limit storage. NOTE: currently imports `APIError` and has a `hooks.before` stub that does nothing meaningful — review before relying.
- `src/config/cloudinary.js` — SDK config; `UPLOAD_FOLDERS`, `ALLOWED_FORMATS` (jpg/jpeg/png/webp), 10MB; `signUpload(folder)` (timestamp, folder `king-communications/<folder>`, allowed_formats, max_file_size, signature); `isOurCloudinaryUrl` (must start `https://res.cloudinary.com/<cloud>/`); `destroyAsset`.
- `src/config/paystack.js` — `paystackFetch` (Bearer secret, throws on status false), `initializeTransaction({email, amountKobo, reference, callbackUrl, metadata})` (NGN), `verifyTransaction(reference)`.
- `src/config/resend.js` — shared Resend client + `EMAIL_FROM`.
- `src/utils/logger.js` — pino with redaction (auth/cookie/password/token/secret/email/phone).
- `src/utils/errors.js` — `ApiError` (status/code/message/details) + static helpers (badRequest/unauthorized/forbidden/notFound/conflict/tooMany/internal); `asyncHandler`.
- `src/utils/money.js` — `nairaToKobo`, `koboToNaira`, `formatNaira` (Intl en-NG), `computeCouponDiscount` (percent of subtotal; **fixed value = kobo directly**; applies max cap and floors at 0, never exceeds subtotal).
- `src/utils/orderNumber.js` — `generateOrderNumber` → `KNG-YYMMDD-XXXXX` using crypto randomInt, unambiguous alphabet (no 0/O/1/I).
- `src/utils/sanitize.js` — `sanitizeRichText` (strict allowlist: p/br/strong/em/u/s/ul/ol/li/h2-4/blockquote/a; a→rel=noopener noreferrer target=_blank; http/https/mailto only), `sanitizePlainText`, `escapeHtml`, `escapeLike`, `slugify`.
- `src/utils/turnstile.js` — `verifyTurnstile(token, remoteIp)` POST to Cloudflare siteverify; false on error.
- `src/middleware/auth.js` — `getSessionProfile` (Better Auth session via `fromNodeHeaders` + DB profile: role/is_disabled/etc), `requireAuth`, `requireVerifiedEmail`, `requireAdmin` (admin/super_admin + verified), `requireSuperAdmin`; sets `req.user`/`req.session`; blocks disabled.
- `src/middleware/csrf.js` — state-changing requests require Origin (or Referer) === siteOrigin AND `X-Requested-With: fetch`; exempts `/api/webhooks`, `/api/internal`, `/api/auth`. NOTE: CSRF exemption of `/api/auth` is intentional (Better Auth handles its own origin checks) — confirm with user.
- `src/middleware/rateLimits.js` — `globalLimiter` 300/15m, `authLimiter` 10/15m, `formsLimiter` 20/15m, `paymentsLimiter` 30/15m; JSON error shape.
- `src/middleware/validate.js` — `validate({body,query,params})` using zod, puts query into `req.validatedQuery` (Express 5 safe); returns 400 `validation_error` with issue details.
- `src/middleware/errorHandler.js` — `notFoundHandler`, `errorHandler` (Zod, PG 23505→409, 23503→409, 22P02/23514→400, 23xxx→400, JSON parse→400; hides details/stack in prod; logs; includes requestId).
- `src/services/settings.js` — `DEFAULT_PUBLIC_SETTINGS` (general/contact/social/appearance/seo/commerce/payments/emails/legal incl. `payments.turnstileSiteKey` default test key), `DEFAULT_PRIVATE_SETTINGS`, `deepMerge`, `getPublicSettings` (falls back to defaults), `getPrivateSettings`, `getAdminSettings`, `upsertSettings({publicSettings,privateSettings})`, `getCurrencySymbol`.
- `src/services/activity.js` — `writeActivity` inserts `activity_log`, never throws.
- `src/services/emails.js` — branded HTML shell; `send` wrapper (Resend, logs+swallows failures); `sendVerificationEmail`, `sendPasswordResetEmail`, `sendOrderPlaced` (customer + admin emails), `sendPaymentReceived`, `sendOrderStatusUpdate` (status copy map), `sendContactMessage`; all values HTML-escaped; uses `formatNaira`.
- `src/services/coupons.js` — `validateCoupon({db, code, subtotalKobo, userId})`: uppercase lookup, active/dates/min/usage_limit/per_user_limit (counts `coupon_redemptions`), computes discount; throws `ApiError.badRequest` with friendly messages; works with pool or tx client.
- `src/services/orders.js` — **largest piece.** Exports:
  - `TRANSITIONS` map + `createOrder({user, input})`: maintenance check; normalize/merge items sorted; resolve shipping (pickup requires enablePickup & uses pickup address; delivery loads owned address); lock products+variants `FOR UPDATE` sorted; validate published/active/stock with per-item failures (`409 stock_unavailable`); compute subtotal from DB prices (variant override); coupon via `validateCoupon` on tx client; delivery fee from `delivery_zones` (reject inactive; 0 pickup); validate payment method (paystack enabled; COD enabled + zone.cod_allowed + not restricted); generate unique order number (SELECT-exists loop); insert order/items/history; decrement stock; insert `stock_adjustments`; increment coupon usage + redemption; expires_at for paystack (orderAutoCancelMinutes); returns order; emails after commit (customer + admin list from settings).
  - `listUserOrders`, `getOrderSummaryItems`, `getUserOrder` (owner-scoped, items/history/payments).
  - `cancelOrderByUser` (pending_payment, or paid not processing; restores stock; refund note if paid).
  - `expirePendingOrders` (up to 50; per-order tx; restore stock; status→failed; history).
  - `listAdminOrders` (status/payment_status/date/q filters, pagination), `getAdminOrder` (items/history/payments/customer), `updateOrderStatus` (transition-validated, restore stock on cancel, optional email), `markOrderPaid` (COD), `setInternalNote`.
  - Helpers `restoreStock` (restores product/variant stock, decrements coupon usage, deletes redemption), `setStatus`.
  - NOTE: `setInternalNote` uses `sanitizePlainText`; `createOrder` uses `withTransaction`; assumed `delivery_zones.state` unique and addresses require `state`.

**Not yet created:** `src/server.js`, all routes, route index, validators, `services/payments.js`, `services/uploads.js`, `services/upload` wiring, migrations (001–004), seed, `scripts/*`, entire frontend, README/DECISIONS/TESTING, sitemap generation, tests.

**Known technical concerns to resolve (do not silently fix — discuss with user):**
1. Better Auth exact schema/column casing + adapter compatibility with pg Pool must be verified against the pinned version; `001_auth.sql` must match Better Auth's expectations exactly.
2. `config/auth.js` has an unused `hooks.before` stub and imports `APIError` — decide whether to remove.
3. CSRF middleware exempts `/api/auth/*`; confirm acceptable.
4. `payments` table `provider` only allows `'paystack'`; COD "mark paid" does not insert a payment row (only updates order). Confirm expected.
5. Fixed-coupon `value` interpreted as kobo (documented here). Confirm with user.
6. No security review/testing done yet; nothing installed or executed.

### 2026-12-06 — Session 2 (user approved: keep code, build everything)

**Status:** Backend is now feature-complete on disk (migrations, seed, services, all routes, server bootstrap). Still **not installed/run/tested** — no live Neon/Cloudinary/Paystack/Resend/Turnstile values. Frontend, docs (`README.md`, `DECISIONS.md`, `TESTING.md`), `vercel.json`, tests still to do.

**Migrations (complete schema + seed):**
- `001_auth.sql` — Better Auth tables (`user`, `session`, `account`, `verification`) with quoted camelCase columns, matching Better Auth 1.2.7 expectations (unverified against a real DB).
- `002_schema.sql` — app tables: `profiles`, `addresses`, `categories`, `brands`, `products`, `product_images`, `product_specs`, `product_variants`, `cart_items` (unique line index incl. `COALESCE(variant_id, zero-uuid)`), `wishlist_items`, `delivery_zones`, `coupons`, `coupon_redemptions` (FK added after `orders`), `orders`, `order_items`, `order_status_history`, `payments`, `stock_adjustments`, `banners`, `home_sections`, `trust_badges`, `pages`, `faqs`, `contact_messages`, `newsletter_subscribers`, `account_deletion_requests`, `site_settings`, `activity_log`. All money `bigint` kobo; status CHECKs mirror PRD transitions.
- `003_indexes_triggers.sql` — `set_updated_at()` + triggers on 16 mutable tables; `products` search-vector trigger + GIN index; slug/order_number/contact indexes.
- `004_seed.sql` — idempotent demo seed: 9 top categories + 10 children, 17 brands (incl. extra `canon`, `google`, `amazon` needed by catalog), 48 products (3 Cloudinary demo images each via `cld-sample*`), specs, 10 variants, 36 states + FCT delivery zones, 3 coupons (`WELCOME10` 10% min ₦50k cap ₦200k, `KING5000` ₦5,000 fixed min ₦100k, `SAVE15` 15% min ₦200k cap ₦500k — substitutes for PRD `FREESHIP` which the percent/fixed model cannot express), 6 pages, 6 FAQs, 4 trust badges, 3 banners, 6 home sections, `site_settings` id=1 public JSON.
- `scripts/migrate.js` — `schema_migrations` tracking, one transaction per file, SSL in prod.
- `scripts/create-super-admin.js` — promotes an existing verified account via profiles upsert; requires `emailVerified`.
- `scripts/generate-sitemap.js` — writes `frontend/sitemap.xml` from published products/categories/pages using `SITE_ORIGIN`.

**Services added:** `payments.js` (`initPaystack`, `verifyPaystackSignature`, idempotent `handleChargeSuccess`: re-verifies with Paystack, checks amount/currency/order, inserts `payments`, marks paid, history, email), `catalog.js` (`listProducts` filters q/category incl. children/brand/price/stock/featured/flash/new/lowStock/status/includeUnpublished/includeCost, `getProductBySlug`, `getRelatedProducts`, `getCategoryTree`, `mapProduct`, exported `loadRelations` + `SELECT_PRODUCT` for admin), `cart.js` (`resolveCartLines` server-side pricing + optional stock failures, `getUserCart`, `assertNoFailures` → `409 stock_unavailable`).

**Validators:** `src/validators/schemas.js` — full zod `.strict()` set: addresses, cart/wishlist, coupon validate, order create/track/number param, profile/account deletion, contact/newsletter, upload sign, admin product create/update (+images/specs/variants), inventory, category, brand, coupon, zone, banner, page, faq, home section, trust badge, order status/note, admin user patch, settings, deletion-request patch, `userIdParam` (text id for `profiles.user_id`).

**Routes (all on disk and mounted by `routes/index.js`):**
- `public.js` — health, settings, home aggregate, categories, brands, products (+related, detail), delivery zones, banners, pages, faqs, trust badges, newsletter, contact (Turnstile only enforced in prod), `POST /track-order` (order number + email, no internal notes), live `sitemap.xml`.
- `account.js` — auth profile, deletion request, addresses CRUD with default handling, cart GET/PUT(full replace, qty clamp)/DELETE, wishlist, coupon preview computed from server cart, order create/list/detail/pay/cancel, upload signing (avatar self-service; other folders verified admin).
- `webhooks.js` — Paystack: HMAC verify on raw body, 401 on bad signature, ACK then async `handleChargeSuccess`.
- `internal.js` — `POST /expire-orders` with timing-safe `x-cron-secret` vs `CRON_SECRET`.
- `admin.js` — `requireAdmin`; dashboard stats (product/order/customer counts, paid revenue, recent orders, low stock, top sellers); products list/detail/create/update/archive/inventory (relations replaced in a transaction; stock adjustments logged); categories; brands; orders list/detail/status/note/mark-paid; customers list/patch (role change super-admin only, no self-role/disable); coupons; delivery zones; banners; pages; faqs; home sections; trust badges; settings (GET admin, PATCH super-admin); contact messages; newsletter; activity; deletion requests. Admin responses are camelCase (products/orders/customers mapped; config rows passed through).
- `index.js` — mounts public, internal, account, `/admin`.
- `server.js` — helmet CSP (self, Cloudinary images, Cloudflare Turnstile, Paystack JS/checkout frame, object/frame-ancestors none), compression, pino-http, CORS=siteOrigin, webhooks with `express.raw` mounted **before** JSON, Better Auth `toNodeHandler` at `/api/auth/*`, CSRF, global limiter on `/api`, API 404, static `frontend/` in dev, central error handler, `ensureConnection` then listen, graceful SIGTERM/SIGINT.

**Fixes applied this session:** upload folder sets now aligned (`products, avatars, banners, brands, categories, pages, site` in both validator and Cloudinary config); `createOrder` maintenance check now reads `settings.general.maintenanceMode`; duplicate `price_kobo` removed from cart variant SELECT; added missing trust-badge/deletion-request/user-id validation schemas.

**Verification done:** `node --check` passed on all 36 `src`/`scripts` JS files. No `npm install`, migration run, or endpoint test yet.

**Still open:** Better Auth table compatibility against real Postgres; `npm install`/migrate; frontend; docs; `vercel.json`; tests; final consistency pass (frontend must send `X-Requested-With: fetch` on mutating calls and use same-origin `/api`).

### 2026-12-06 - Session 3 (storefront, admin SPA, deploy config, docs)

**Frontend shipped (all plain HTML + ES modules, verified `node --check`):**
- Design system: `css/variables.css`, `base.css`, `components.css`, `layout.css` (cart/PDP/checkout/auth/account + appended `.prose` article styles), `css/admin.css` (~400 lines, dark sidebar shell, tables, repeaters, settings grid).
- Shared modules: `js/api.js` (`api`, `ApiError`, `errorMessage`; same-origin credentials, 20s timeout, one retry on 502/503/504/network), `js/store.js` (settings cache, `formatMoney`, cart localStorage `king_cart_v1` + `king:cart` event, order payloads), `js/ui.js` (DOM helpers, icons, product cards, skeletons, empty/error states, toasts, badges), `js/header.js`, `js/footer.js`.
- Storefront pages: `index.html`+`home.js`, `shop.html`+`shop.js`, `product.html`+`product.js`, `cart.html`+`cart.js`, `checkout.html`+`checkout.js` (auth/verify gates, delivery vs pickup, saved addresses + inline form, zone fee, COD gating, coupon, order create → Paystack redirect), `order-success.html`, `track-order.html`, `login/register/forgot-password/reset-password/verify-email` + `auth.js`, `account.html`+`account.js` (profile/avatar, orders paging+detail+pay/cancel, wishlist, addresses, security + deletion request), `contact.html`+`contact.js` (Turnstile explicit render, FAQ accordion), `page.html`+`page.js` (client sanitizer + `.prose`), `404.html`, `robots.txt`.
- Admin SPA: `admin/index.html` (noindex) + `js/admin.js` hash router with login gate (`/api/auth/sign-in/email` → `/api/auth/me` role check), grouping sidebar, dashboard, product list + full editor (images/specs/variants repeaters, Cloudinary signed upload with client-side >600 KB compression, archive), orders list/detail (status, note, mark paid, history, items), customers (role super-admin only), messages/newsletter/activity/deletion requests, settings editor (flattened public groups + private JSON; super-admin only), and a generic resource engine for categories, brands, coupons, delivery zones, banners, pages, FAQs, home sections, trust badges.
- Deploy config: `frontend/vercel.json` with `cleanUrls`, `/api/:path*` rewrite to Render (placeholder `YOUR-RENDER-SERVICE`), CSP (self + Cloudinary images + Turnstile + Paystack frame; no webfonts), HSTS, nosniff, Referrer-Policy, Permissions-Policy, X-Frame-Options DENY, and `/admin*` `X-Robots-Tag: noindex, nofollow`.

**Fixes/verification this session:** admin.js route highlight/title for product/order detail; removed double-escaping of product name in admin title; settings `data-setting` now carries the full dotted path (save no longer writes top-level keys); backend `adminProduct` now returns `weightGrams` for the edit form; removed unused `placeholderImage` import from `home.js`; admin boot now loads public settings so money formatting uses the configured symbol. `node --check` passes for `frontend/js/admin.js`, `backend/src/routes/admin.js`, `frontend/js/pages/home.js`. Admin page class tokens checked against CSS (all static classes present). Cart markup aligned with `.cart-layout`/`.cart-line` CSS.

**Docs created:** `README.md` (setup, env, deploy, scripts, security), `DECISIONS.md` (D1–D12), `TESTING.md` (manual verification plan).

**Still not done:** no live credentials, so no install-migrate-run or endpoint/browser testing; Better Auth vs real Postgres unverified; `vercel.json` Render host still a placeholder; automated tests absent; final production smoke test pending.

### Session 4 — local Postgres + disk uploads (2026-12-06)

User chose to run locally first: **local Postgres + on-disk uploads**, keeping the Cloudinary path for later. Scope limited to code/config (no Postgres install, no migrations run).

- New `backend/src/services/storage.js`: storage abstraction selected by `STORAGE_DRIVER` (`local` default, `cloudinary` opt-in). Exposes `signUpload`, `saveLocalFile`, `deleteUpload`, `isOurUploadUrl`, plus the shared folder/format/size constants.
- `STORAGE_DRIVER=local`: `POST /api/uploads/sign` returns `{provider:"local", uploadUrl:"/api/uploads/local", folder, allowedFormats, maxFileBytes}`; new `POST /api/uploads/local` accepts a raw image body (`express.raw`, 10 MB), validates folder/MIME/size, writes `backend/uploads/<folder>/<uuid>.<ext>`, returns an absolute `{url, publicId, provider}`. Non-avatar folders keep the verified-admin rule.
- `server.js` mounts `/uploads` statically (immutable caching in production). `.gitignore` excludes `backend/uploads/`.
- Frontend helper `frontend/js/uploads.js` branches on the server `provider`; `admin.js` `uploadImage` and the account avatar flow now call it (Cloudinary branch preserved).
- Cloudinary env vars are now optional and validated only when `STORAGE_DRIVER=cloudinary`; the SDK config is guarded.
- Postgres: `DATABASE_SSL=auto|require|disable` (TLS only in production by default) in `config/db.js` and `scripts/migrate.js`, so a local server works without TLS.
- Updated `.env.example`, `README.md` (prereqs/env/local setup), `DECISIONS.md` (D13), and `TESTING.md` (local upload checks). `node --check` passes on all changed JS.
- CSS/JS asset links in every HTML file are now document-relative (`css/…`, `js/…`; admin `../css`, `../js`) instead of root-absolute.
- Static site moved out of `frontend/` to the repository root (`index.html`, `admin/`, `css/`, `js/`, `vercel.json`, `robots.txt`) so hosts serve the landing page at `/`. `backend/src/server.js` now serves the repo root in dev but blocks `/backend/*`; `generate-sitemap.js` writes root `sitemap.xml`; added `.vercelignore` (backend/docs) and allowed Render image origins in the Vercel CSP. Live-verification notes below still apply.

**Still not done (Session 4):** no local Postgres created, no `npm install`/`migrate`/run, no upload exercised in a browser; production local-disk images need a persistent disk (or switch to Cloudinary) and CSP will need the API origin if frontend/API are split.

### Session 5 — Neon Postgres + Object Storage (2026-12-06)

Linked the project to Neon (`twilight-base-12891208`, production branch) with `neon init`/`neon deploy`; `.env.local` holds the injected credentials (git-ignored). Wired only the services the app needs:

- **Postgres:** migrated the full schema + seed to Neon using the direct connection (pooled URL for runtime, `DATABASE_SSL=require`). Fixed seed type errors in `004_seed.sql` (text literals inserted into integer `sort_order` for trust badges and banners) and made `scripts/migrate.js` print connection/apply errors instead of swallowing them.
- **Object Storage:** added an `s3` driver to `services/storage.js` (`@aws-sdk/client-s3`, path-style, public-read bucket `uploads`); `POST /api/uploads/file` now serves local and S3, `js/uploads.js` branches on the advertised provider. Bucket was recreated as `public_read` (access is immutable after creation) and credentials were refreshed. API CSP allows the storage origin dynamically; `vercel.json` allows the branch storage host.
- Added root `scripts/build-check.mjs` + `npm run build` (checks every JS file and that the static entrypoints exist). `.env.example` documents the S3 variables.
- Verified: `npm run build` passes (55 files), migrations applied, API health + products OK (48 products/144 images), S3 PUT + anonymous GET 200 `image/png`, and an app-level signup → sign-in → signed upload → public image GET all succeeded (201/200).
- Fixed nested product grids (`home.js`, `shop.js`, `product.js` appended a whole `.product-grid` inside an existing `.product-grid`, squeezing cards into one column) and made the whole product card navigate to `product.html?slug=…` on click while leaving wishlist/add-to-cart buttons independent.
- Added a global `.icon` size (20×20, non-shrinking) in `base.css`; inline SVG icons had no intrinsic size and rendered at the browser default 300×150 outside the few contexts that sized them.
- Clarified the existing admin media settings: Categories → edit → **Category image** (upload or URL, shown on the home category card) and Banners → edit → **Carousel image (desktop/mobile)**. Both already persisted to `image_url` / `image_desktop_url` / `image_mobile_url`; only labels and hints changed.
- Fixed literal "null" text: `Node.replaceChildren` stringifies `null` (unlike `el`), so product price extras and the contact page's maps/social buttons now filter absent children. Added `.product-grid > .empty { grid-column: 1 / -1; }` so empty search results center across the grid instead of sitting in the top-left cell.
- Cart quantity controls: `updateQty` now updates the in-memory line before re-rendering (previously only localStorage changed, so the UI looked stale until refresh); button padding/line-height and `.qty-sm` sizes were normalized so the +/− glyphs center.
- Cart layout: the page heading now renders inside the left column, so the order summary card starts on the same line as "Your Cart" on desktop (28px below the header).
- Auth fix: the custom endpoints `/api/auth/me` and `/api/auth/profile` were shadowed by Better Auth's `/api/auth/*` handler (404). They now live at `/api/account/me` and `/api/account/profile`, with `store.js`, `admin.js` and the account page updated to match.
- Signup 422 diagnosis: Better Auth returns `{"message":"User already exists"}` for a duplicate email, but `api.js` only read `error.message` so the UI showed a generic failure. `api.js` now also surfaces top-level `message`/`error` strings. Probe account was removed from Neon.
- Repaired double-encoded UTF-8 ("mojibake") strings across `js/admin.js` and `js/pages/account.js`, and removed stray BOMs from `js/store.js`; a full text-file scan now finds no remaining mojibake sequences.
- Typography: self-hosted Plus Jakarta Sans (`fonts/PlusJakartaSans-latin.woff2`, 27 KB variable font) with `@font-face` in `variables.css`; `--font-sans` and `--font-display` now use it site-wide (no external font request).
- Performance: product-card images reuse Cloudinary's `f_auto,q_auto` transform at `w_400` instead of `w_800`, and lazy images request `decoding="async"`.
- Account tabs now load their data in `setTab` (and on `hashchange`), so returning to Orders re-fetches from the API instead of showing the stale empty state; `main` shares the same `loadTabData` helper.
- On screens below 900px the account sidebar becomes a horizontal, scrollable tab bar (`position: static`, no sticky overlay), so it no longer covers page content while scrolling.
- The header account action now shows the signed-in user's avatar (when set) in place of the generic user icon, with their first name underneath; the mobile rule still hides only text labels, not the avatar.
- Admin tables now serialize DOM-returning cell renderers (`statusBadge`) with `outerHTML` instead of printing `[object HTMLSpanElement]`; the order detail status row does the same.
- Category image upload: the admin upload only fills the URL field until the form is saved. The uploaded Phones image was attached to `categories.image_url` directly, and the upload toast now says "click Save to apply".
- Added mock category artwork (gradient + line-icon SVGs in `images/categories/`, uploaded to Neon Object Storage) and set every top-level category's `image_url`, so the home "Shop by category" cards show images instead of letters.
- Variant option buttons are now a stacked flex layout (name + price with gap), the hero carousel content is anchored bottom-left, and a small-screen pass hides header labels, stacks cart line actions, un-sticks the summary, and tightens hero/PDP/card padding. All pages already have a viewport meta tag.

**Not needed from the Neon bundle:** Neon Auth (app uses its own Better Auth), Functions (Express runs as a server; only the demo `hello` exists), AI Gateway (no AI features), Realtime (no live features). Cloudinary is no longer needed while object storage is active. Paystack (payments), Resend (email) and Turnstile (captcha) remain external; a frontend host is still needed for a public demo.

### Session 6 - Kin8ix branding (2026-12-06)

- Added the supplied brand package under `images/brand/` (logos, favicons, social/OG images), with `favicon.ico` and `favicon.svg` at the site root.
- Every HTML page (storefront and admin) now declares favicons, apple-touch icon, `site.webmanifest`, OG/Twitter image metadata. The OG image is hosted on Neon Object Storage so the URL is absolute and WhatsApp can fetch it.
- `site.webmanifest` added with the Kin8ix name and 192/512 icons.
- Fixed the Vercel `vercel.json` header source: the invalid `/(admin|admin/(.*))` pattern is split into `/admin` and `/admin/(.*)`. The Vercel project had been linked with Root Directory `backend` and an Express preset, so it deployed the API instead of the site; project settings were reset to the repo root, framework Other and Node 24, Deployment Protection was disabled, and `scripts/vercel-build.mjs` now copies only the static frontend into `dist/` for deployment. The `/api` rewrite now targets `https://kin8ix-stores.onrender.com`; GET requests work, but mutating/auth requests return 403 until Render's `SITE_ORIGIN` is set to the Vercel URL.
- Header, footer, drawer, auth pages and admin sidebar now render the Kin8ix logo; the store name is retained as visually hidden text for accessibility. Logo variants are matched to their background: the navy (`light`) mark on white surfaces and the cream (`dark`) mark on dark surfaces. Header logo is 46px tall (42px in the footer, 32px in the admin sidebar).
- Replaced every occurrence of the old brand name with **Kin8ix E-Commerce** across code, docs, seed data, settings defaults, and live Neon rows (`site_settings`, `pages`, demo order addresses). The old `@kingcommunications.ng` support/orders/reply-to addresses are now `kinetix.technologies.web@gmail.com`. Old-name and old-domain scans are both zero.

---

## 12. DECISIONS LOG (mirror into DECISIONS.md later)

- **D1:** Fixed-value coupons store `value` in kobo (all money is kobo). Adopted during the build (see `DECISIONS.md`).
- **D2:** CSRF exempts `/api/auth/*` and `/api/internal/*` and `/api/webhooks/*` (each has its own protection). Adopted (see `DECISIONS.md`).
- **D3:** Auth middleware reads role from `profiles` on every request. (PRD-mandated.)
- **D4:** Email sends happen after DB commit and never block the order. (PRD-mandated.)
- **D5:** `${SITE_ORIGIN}` is a single canonical origin for CORS/CSRF/auth baseURL.

---

## 13. OPEN QUESTIONS (ASK USER BEFORE PROCEEDING)

1. **Consent to continue?** Rules now require explicit consent per implementation step. Which phase/file should be built next?
2. Confirm D1 (fixed coupon in kobo) and D2 (auth CSRF exemption).
3. Confirm the Better Auth approach (pg Pool + committed `001_auth.sql` matching Better Auth 1.2.7) vs generating the schema with the CLI during setup.
4. ~~Live services now?~~ Partly resolved (Session 4): run on local Postgres + disk uploads; Cloudinary/Paystack/Resend/Turnstile values are supplied later. `DATABASE_SSL` handles local vs Neon.
5. Any branding assets (logo) or is the seeded placeholder branding fine for the demo?
6. Should the pre-rules backend code be reviewed/kept as-is, or refactored to the new minimal-comment rule everywhere before continuing?

---

## 14. HOW TO CONTINUE (for the next agent)

1. Read `C:\Users\DELL\Downloads\King PRD.md` in full and this file in full.
2. Respect RULES 1–4. Ask before new scope or deviations.
3. MVP code and docs are on disk. Local mode: create a Postgres DB, set `backend/.env` (`DATABASE_URL`, `STORAGE_DRIVER=local`, plus Paystack/Resend/Turnstile test keys), `npm install`, `npm run migrate`, create an admin, run the API, then execute `TESTING.md`.
4. Replace the `YOUR-RENDER-SERVICE` placeholder in `frontend/vercel.json` with the real Render host before deploying.
5. After each change, append a dated entry to Section 11 and update decisions/open questions; record test results in `TESTING.md`.
