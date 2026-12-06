import { pool } from "../config/db.js";
import { logger } from "../utils/logger.js";

/**
 * Default public settings. The admin panel edits these, but defaults guarantee
 * the storefront renders even before the settings row is saved for the first
 * time. Keep public defaults free of any secret.
 */
export const DEFAULT_PUBLIC_SETTINGS = {
  general: {
    storeName: "Kin8ix E-Commerce",
    tagline: "Premium gadgets, delivered nationwide.",
    logoLight: "/images/brand/kin8ix-logo-light.png",
    logoDark: "/images/brand/kin8ix-logo-dark.png",
    favicon: "/favicon.ico",
    currencySymbol: "₦",
    timezone: "Africa/Lagos",
    maintenanceMode: false,
    maintenanceMessage: "We are performing scheduled maintenance. Please check back soon.",
  },
  contact: {
    supportEmail: "kinetix.technologies.web@gmail.com",
    adminEmails: "kinetix.technologies.web@gmail.com",
    phones: ["+234 800 000 0000"],
    whatsapp: "2348000000000",
    address: "12 Marina Road, Lagos Island, Lagos, Nigeria",
    mapsLink: "https://maps.google.com/?q=Lagos",
    businessHours: "Mon–Sat, 9:00 AM – 7:00 PM",
  },
  social: {
    facebook: "",
    instagram: "",
    x: "",
    tiktok: "",
    youtube: "",
    linkedin: "",
    telegram: "",
    whatsappChannel: "",
  },
  appearance: {
    primaryColor: "#0B1220",
    secondaryColor: "#D4A017",
    accentColor: "#D4A017",
    announcementBar: { text: "", link: "", enabled: false },
    footerAbout: "Kin8ix E-Commerce is Nigeria's home of authentic gadgets — phones, laptops, consoles, audio and more.",
    footerLinks: [
      { label: "About Us", href: "/page.html?slug=about" },
      { label: "Contact", href: "/contact.html" },
      { label: "Track Order", href: "/track-order.html" },
    ],
  },
  seo: {
    metaTitle: "Kin8ix E-Commerce — Phones, Laptops, Consoles & Gadgets in Nigeria",
    metaDescription:
      "Shop authentic phones, tablets, laptops, gaming consoles, audio and accessories at Kin8ix E-Commerce. Fast nationwide delivery and secure payment.",
    shareImage: "",
    gaId: "",
    metaPixelId: "",
  },
  commerce: {
    lowStockThreshold: 5,
    maxQtyPerOrder: 10,
    orderAutoCancelMinutes: 60,
    enableWishlist: true,
    enableCoupons: true,
    enablePickup: true,
    pickupAddress: "Kin8ix E-Commerce, 12 Marina Road, Lagos Island, Lagos",
  },
  payments: {
    enablePaystack: true,
    paystackPublicKey: "",
    enableCod: true,
    codRestrictedStates: [],
    bankTransferInstructions: "",
    turnstileSiteKey: "1x00000000000000000000AA",
  },
  emails: {
    senderName: "Kin8ix E-Commerce",
    replyTo: "kinetix.technologies.web@gmail.com",
  },
  legal: {
    cookieBannerText:
      "We use cookies to remember your cart and improve your shopping experience.",
    termsSlug: "terms",
    privacySlug: "privacy",
  },
};

export const DEFAULT_PRIVATE_SETTINGS = {
  // Private flags/notes that must never be served publicly.
  analytics: {},
};

function deepMerge(base, override) {
  if (Array.isArray(base) || Array.isArray(override)) {
    return override === undefined ? base : override;
  }
  if (typeof base !== "object" || base === null) return override ?? base;
  if (typeof override !== "object" || override === null) return base;
  const out = { ...base };
  for (const key of Object.keys(override)) {
    out[key] = deepMerge(base[key], override[key]);
  }
  return out;
}

async function loadRow() {
  const { rows } = await pool.query(
    `SELECT public, private FROM site_settings WHERE id = 1`
  );
  return rows[0] || null;
}

export async function getPublicSettings() {
  try {
    const row = await loadRow();
    if (!row) return DEFAULT_PUBLIC_SETTINGS;
    return deepMerge(DEFAULT_PUBLIC_SETTINGS, row.public || {});
  } catch (err) {
    logger.error({ err }, "Failed to load public settings; using defaults");
    return DEFAULT_PUBLIC_SETTINGS;
  }
}

export async function getPrivateSettings() {
  const row = await loadRow();
  return deepMerge(DEFAULT_PRIVATE_SETTINGS, row?.private || {});
}

export async function getAdminSettings() {
  const row = await loadRow();
  return {
    public: deepMerge(DEFAULT_PUBLIC_SETTINGS, row?.public || {}),
    private: deepMerge(DEFAULT_PRIVATE_SETTINGS, row?.private || {}),
  };
}

export async function upsertSettings({ publicSettings, privateSettings }) {
  const current = await getAdminSettings();
  const nextPublic = publicSettings ? deepMerge(current.public, publicSettings) : current.public;
  const nextPrivate = privateSettings ? deepMerge(current.private, privateSettings) : current.private;

  await pool.query(
    `INSERT INTO site_settings (id, public, private)
     VALUES (1, $1, $2)
     ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, private = EXCLUDED.private`,
    [JSON.stringify(nextPublic), JSON.stringify(nextPrivate)]
  );
  return { public: nextPublic, private: nextPrivate };
}

/** Convenience accessor for the currency symbol used in emails. */
export async function getCurrencySymbol() {
  const s = await getPublicSettings();
  return s.general?.currencySymbol || "₦";
}
