# Testing

No automated suites exist yet (`npm test` runs `node --test` with no files).
This is the manual verification plan. Record results and dates as you go.

## 0. Static checks (no credentials needed)

```powershell
cd backend
node --check src/server.js
Get-ChildItem -Recurse -Filter *.js src,scripts | ForEach-Object { node --check $_.FullName }
cd ..
Get-ChildItem -Recurse -Filter *.js js | ForEach-Object { node --check $_.FullName }
```

Expected: every command exits 0. `node --check` cannot parse `.html` files.

## 1. Environment + database

- [ ] `npm install` completes without errors (a zod peer warning from
      `better-auth` internals is currently expected and non-fatal).
- [ ] `npm run migrate` applies 001–004 exactly once; re-running is a no-op.
      (Local Postgres works with `DATABASE_SSL=auto` / `disable`.)
- [ ] Re-running `004_seed.sql` is idempotent (no duplicate coupons/products).
- [ ] `select count(*) from products;` returns 48; coupons = 3; zones = 37.
- [ ] `npm run create-super-admin` promotes a verified user.
- [ ] With `STORAGE_DRIVER=local`, `GET /api/uploads/sign` (admin) returns
      `{provider:"local", uploadUrl:"/api/uploads/local", ...}`.
- [ ] Upload a product image and an avatar; files appear under
      `backend/uploads/<folder>/` and load from `/uploads/...` in the browser.
- [ ] Reject an upload >10 MB or a non-image → 400.

## 2. API smoke tests

- [ ] `GET /api/health` → `{status:"ok"}`.
- [ ] `GET /api/settings/public` → `{settings}` with gold branding.
- [ ] `GET /api/home` returns banners, sections, categories, brands,
      trustBadges, featured, flashDeals, newArrivals, bestSellers.
- [ ] `GET /api/products?page=1&limit=12` returns `{products,total,page,limit}`.
- [ ] Product detail by slug; `/related` non-empty.
- [ ] Unknown product slug → 404 with `{error:{code,message}}`.
- [ ] `POST /api/coupons/validate` with `WELCOME10` on a ≥₦50,000 cart applies
      the cap; with a too-small cart → 400.
- [ ] `POST /api/track-order` works with order number + matching email only.

## 3. Auth and account

- [ ] Register → verification email → verify → sign in (auto sign-in after verify).
- [ ] Unverified user can browse but not create an order.
- [ ] Forgot/reset password signs the user in on the reset page.
- [ ] `/api/auth/me` returns role/flags; account page edits name, phone, avatar.
- [ ] Address add/edit/delete and default switch persist.
- [ ] Cart: guest localStorage works; after login the server cart wins when local
      is empty; quantity clamp at 10 and stock caps.
- [ ] Wishlist add/remove is per user.
- [ ] Account deletion request creates an `open` row.

## 4. Checkout and payments

- [ ] Checkout blocks guests (`?next=` round trip) and unverified emails.
- [ ] Delivery zone fee comes from the DB; pickup hides the address fields.
- [ ] COD hidden where `cod_allowed = false` or `enableCod` off.
- [ ] Coupon discount and totals recompute server-side; tampering is rejected.
- [ ] Order number matches `^KNG-\d{6}-[A-Z0-9]{5}$`.
- [ ] Paystack test card → callback page confirms paid exactly once (webhook +
      callback are idempotent).
- [ ] Forged webhook payload fails HMAC (401) and does not mark paid.
- [ ] Amount/currency mismatch is rejected.
- [ ] Cancel order only allowed before payment/processing.
- [ ] `POST /api/internal/expire-orders` without/with bad secret → 401; with the
      secret expires stale `pending_payment` orders and restores stock.
- [ ] Stock decrements on order, restores on cancel/expire; no overselling under
      concurrent purchases of the last unit.

## 5. Admin SPA (`/admin`)

- [ ] Non-admin login is refused and the session is signed out.
- [ ] Non-super-admin sees Settings read-only; only super admin can save.
- [ ] Dashboard totals/recent orders/low stock/best sellers render.
- [ ] Products: create with uploads, specs and variants; edit; archive; inventory
      update logs a stock adjustment; money fields round-trip in ₦/kobo.
- [ ] Generic resources (categories, brands, coupons, zones, banners, pages,
      FAQs, home sections, badges) create/edit/delete and reflect on the store.
- [ ] Orders: filter, open detail, change status (email sent), internal note,
      mark paid.
- [ ] Customers: search, disable, promote (super admin only, not self).
- [ ] Messages mark read/delete; newsletter delete; activity list; deletion
      requests toggled open/done.
- [ ] `/admin` sends `X-Robots-Tag: noindex, nofollow` in production.

## 6. Frontend UX

- [ ] Header search, account menu, cart badge (`king:cart`) update live.
- [ ] Mobile nav and admin sidebar collapse correctly; no horizontal scroll.
- [ ] Product cards show uploaded images (local `/uploads` or Cloudinary) with
      fallback placeholders.
- [ ] Skeletons/empty/error states show on slow or failed requests.
- [ ] `.prose` pages sanitize HTML (script/on* attributes removed).
- [ ] Contact and newsletter forms work; prod requires Turnstile.
- [ ] 404 page renders for unknown paths.

## 7. Production checks

- [ ] Vercel headers: CSP, HSTS, nosniff, Referrer-Policy, Permissions-Policy,
      X-Frame-Options present; `/admin*` noindex.
- [ ] `vercel.json` rewrite points at the real Render host (no
      `YOUR-RENDER-SERVICE` placeholder remains).
- [ ] API CORS allows only `SITE_ORIGIN`; cookies are Secure.
- [ ] Paystack webhook reachable and verified in the dashboard.
- [ ] GitHub Actions cron secret works and expires orders.
- [ ] `sitemap.xml` matches `SITE_ORIGIN` and lists published content.
- [ ] `npm run audit` reviewed.
