# Decisions Log

Deviations and choices made while implementing the PRD. Update alongside `king.md`.

## D1 — Fixed coupon value stored in kobo
All money in the system is integer kobo. A `fixed` coupon's `value` is the kobo
discount (e.g. ₦5,000 → `500000`), while a `percent` coupon's `value` is an integer
percentage. This keeps a single money unit and avoids float math.

## D2 — CSRF exemptions
CSRF origin checking is skipped for `/api/auth/*`, `/api/internal/*` and
`/api/webhooks/*`. Each has independent protection: Better Auth's own CSRF/cookie
handling, a timing-safe `x-cron-secret`, and Paystack HMAC signature verification.
Every other mutating route requires same-origin + `X-Requested-With: fetch`.

## D3 — Role read per request
Roles are read from `profiles` on every authenticated request rather than trusted
from a cached session, so demotions/role changes take effect immediately.

## D4 — Emails after commit
Order/payment emails are dispatched after the transaction commits and are
non-blocking; an email failure never rolls back an order.

## D5 — Canonical origin
`SITE_ORIGIN` (trailing slash stripped) is the single trust origin used for CORS,
CSRF checks and the Better Auth base URL. It must match the deployed frontend.

## D6 — Coupon substitutions
The PRD examples included `FREESHIP`, which the fixed/percent coupon model cannot
express. Seed data instead uses `WELCOME10`, `KING5000` and `SAVE15` (see
`004_seed.sql`). Delivery-fee waivers would need a separate coupon type.

## D7 — Extra seed brands
The PRD catalog references products needing `canon`, `google` and `amazon` brands,
so the seed adds them on top of the PRD brand list.

## D8 — Single-page admin
Admin is one `admin/index.html` + `js/admin.js` hash-router SPA
instead of one HTML file per admin page. It is `noindex, nofollow`, excluded from
the public nav, and every `/api/admin/*` route is guarded server-side by
`requireAdmin` (verified email + role).

## D9 — System font stack, no webfonts
The CSP intentionally does not allow Google Fonts; the design system uses a
system font stack. `style-src` permits `fonts.googleapis.com` only as a fallback
for any future inline stylesheet; no font files are fetched.

## D10 — Seed images
Demo products use Cloudinary's public `cld-sample*` sample images. Replace them
with real Cloudinary uploads through the admin before launch.

## D11 — Turnstile in development
Contact and newsletter submissions skip Turnstile only when
`NODE_ENV !== "production"`; production always requires a valid token.

## D12 — COD restrictions
Cash-on-delivery is only offered for zones with `cod_allowed = true` and when
`payments.enableCod` is on. The seed restricts COD in Bayelsa, Borno and Yobe
(PRD-flagged higher-risk states); this is a business decision, not a security
boundary.

## D13 — Pluggable image storage (local now, Cloudinary later)
`STORAGE_DRIVER` selects `local` (default) or `cloudinary`. Local mode serves
`/uploads` from `backend/uploads/` and accepts a raw image body at
`POST /api/uploads/local`; the Cloudinary path keeps signed direct uploads. The
frontend calls one helper, `js/uploads.js`, which branches on the
server-provided `provider`, so switching later is an env change plus the three
`CLOUDINARY_*` values. Local disk is for development/single-host runs; production
needs a persistent disk or Cloudinary. `DATABASE_SSL=auto` keeps TLS in
production and plain connections for local Postgres.
