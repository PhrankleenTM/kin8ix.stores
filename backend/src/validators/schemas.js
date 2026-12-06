import { z } from "zod";

export const uuid = z.string().uuid();
export const money = z.coerce.number().int().min(0).max(9_000_000_000_000);
export const nairaPhone = z
  .string()
  .transform((v) => v.replace(/[\s()-]/g, ""))
  .refine((v) => /^(?:\+?234|0)[789][01]\d{8}$/.test(v), "Enter a valid Nigerian phone number");

export const pagination = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});

export const idParam = z.object({ id: uuid });
export const userIdParam = z.object({ id: z.string().min(1).max(100) });
export const slugParam = z.object({ slug: z.string().min(1).max(200) });

// --- Addresses -------------------------------------------------------------
export const addressCreate = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    phone: nairaPhone,
    state: z.string().trim().min(2).max(80),
    city: z.string().trim().min(2).max(120),
    street: z.string().trim().min(5).max(300),
    landmark: z.string().trim().max(200).optional().default(""),
    isDefault: z.boolean().optional().default(false),
  })
  .strict();

export const addressUpdate = addressCreate.partial().strict();

// --- Cart / wishlist -------------------------------------------------------
export const cartLine = z
  .object({
    productId: uuid,
    variantId: uuid.nullable().optional(),
    quantity: z.coerce.number().int().min(1).max(10),
  })
  .strict();

export const cartPut = z
  .object({ items: z.array(cartLine).max(30) })
  .strict();

export const wishlistItem = z.object({ productId: uuid }).strict();

// --- Coupons ---------------------------------------------------------------
export const couponValidate = z
  .object({
    code: z.string().trim().min(1).max(40),
    items: z.array(cartLine).min(1).max(30),
  })
  .strict();

// --- Orders ----------------------------------------------------------------
export const orderCreate = z
  .object({
    items: z.array(cartLine).min(1).max(30),
    deliveryMethod: z.enum(["delivery", "pickup"]),
    paymentMethod: z.enum(["paystack", "cod"]),
    addressId: uuid.nullable().optional(),
    couponCode: z.string().trim().min(1).max(40).nullable().optional(),
    shippingFullName: z.string().trim().min(2).max(120).optional(),
    shippingPhone: nairaPhone.optional(),
  })
  .strict();

export const orderTrack = z
  .object({
    orderNumber: z.string().trim().regex(/^KNG-\d{6}-[A-Z0-9]{5}$/i, "Enter a valid order number"),
    email: z.string().trim().email(),
  })
  .strict();

export const orderNumberParam = z.object({
  orderNumber: z.string().trim().regex(/^KNG-\d{6}-[A-Z0-9]{5}$/i),
});

// --- Auth profile ----------------------------------------------------------
export const profileUpdate = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: nairaPhone.nullable().optional(),
    avatarUrl: z.string().url().max(500).nullable().optional(),
  })
  .strict();

export const passwordChange = z
  .object({
    currentPassword: z.string().min(8).max(200),
    newPassword: z.string().min(8).max(200),
  })
  .strict();

export const accountDeletion = z
  .object({ note: z.string().trim().max(1000).optional().default("") })
  .strict();

// --- Forms -----------------------------------------------------------------
export const contactMessage = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(200),
    phone: z.string().trim().max(30).optional().default(""),
    subject: z.string().trim().max(160).optional().default(""),
    message: z.string().trim().min(10).max(4000),
    turnstileToken: z.string().max(4000).optional(),
  })
  .strict();

export const newsletterSignup = z
  .object({
    email: z.string().trim().email().max(200),
    turnstileToken: z.string().max(4000).optional(),
  })
  .strict();

// --- Uploads ---------------------------------------------------------------
export const uploadSign = z
  .object({
    folder: z.enum(["products", "avatars", "banners", "brands", "categories", "pages", "site"]),
    resourceType: z.enum(["image", "video"]).optional().default("image"),
  })
  .strict();

// --- Admin: catalog --------------------------------------------------------
const bool = z.boolean();
const int = z.coerce.number().int();

export const productImage = z
  .object({
    url: z.string().url().max(1000),
    publicId: z.string().max(300).nullable().optional(),
    altText: z.string().max(300).nullable().optional(),
    sortOrder: int.min(0).max(100).optional().default(0),
  })
  .strict();

export const productSpec = z
  .object({
    key: z.string().trim().min(1).max(120),
    value: z.string().trim().min(1).max(500),
    sortOrder: int.min(0).max(100).optional().default(0),
  })
  .strict();

export const productVariant = z
  .object({
    id: uuid.optional(),
    name: z.string().trim().min(1).max(160),
    sku: z.string().trim().min(1).max(80),
    priceKobo: money.nullable().optional(),
    stockQuantity: int.min(0).max(1_000_000),
    imageUrl: z.string().url().max(1000).nullable().optional(),
    isActive: bool.optional().default(true),
  })
  .strict();

export const productCreate = z
  .object({
    name: z.string().trim().min(2).max(200),
    slug: z.string().trim().regex(/^[a-z0-9-]{2,200}$/).optional(),
    sku: z.string().trim().min(1).max(80),
    brandId: uuid.nullable().optional(),
    categoryId: uuid.nullable().optional(),
    shortDescription: z.string().trim().max(400).optional().default(""),
    description: z.string().max(20_000).optional().default(""),
    priceKobo: money,
    compareAtPriceKobo: money.nullable().optional(),
    costPriceKobo: money.nullable().optional(),
    stockQuantity: int.min(0).max(1_000_000).default(0),
    lowStockThreshold: int.min(0).max(10_000).default(5),
    weightGrams: int.min(0).max(1_000_000).nullable().optional(),
    status: z.enum(["draft", "published", "archived"]).default("draft"),
    isFeatured: bool.optional().default(false),
    isNew: bool.optional().default(false),
    isFlashDeal: bool.optional().default(false),
    flashDealEndsAt: z.string().datetime().nullable().optional(),
    metaTitle: z.string().trim().max(200).optional().default(""),
    metaDescription: z.string().trim().max(400).optional().default(""),
    images: z.array(productImage).max(12).optional().default([]),
    specs: z.array(productSpec).max(40).optional().default([]),
    variants: z.array(productVariant).max(40).optional().default([]),
  })
  .strict();

export const productUpdate = productCreate.partial().strict();

export const inventoryPatch = z
  .object({
    stockQuantity: int.min(0).max(1_000_000),
    lowStockThreshold: int.min(0).max(10_000).optional(),
    reason: z.string().trim().min(2).max(200).optional().default("Manual adjustment"),
  })
  .strict();

export const categoryBody = z
  .object({
    parentId: uuid.nullable().optional(),
    name: z.string().trim().min(2).max(120),
    slug: z.string().trim().regex(/^[a-z0-9-]{2,120}$/).optional(),
    imageUrl: z.string().url().max(1000).nullable().optional(),
    sortOrder: int.min(0).max(10_000).optional().default(0),
    isActive: bool.optional().default(true),
  })
  .strict();
export const categoryUpdate = categoryBody.partial().strict();

export const brandBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    slug: z.string().trim().regex(/^[a-z0-9-]{1,120}$/).optional(),
    logoUrl: z.string().url().max(1000).nullable().optional(),
    isActive: bool.optional().default(true),
  })
  .strict();
export const brandUpdate = brandBody.partial().strict();

// --- Admin: commerce -------------------------------------------------------
export const couponBody = z
  .object({
    code: z.string().trim().toUpperCase().min(2).max(40),
    type: z.enum(["percent", "fixed"]),
    value: int.min(0).max(100_000_000),
    minOrderKobo: money.optional().default(0),
    maxDiscountKobo: money.nullable().optional(),
    usageLimit: int.min(0).nullable().optional(),
    perUserLimit: int.min(0).max(1000).optional().default(1),
    startsAt: z.string().datetime().nullable().optional(),
    endsAt: z.string().datetime().nullable().optional(),
    isActive: bool.optional().default(true),
  })
  .strict();
export const couponUpdate = couponBody.partial().strict();

export const zoneBody = z
  .object({
    state: z.string().trim().min(2).max(80),
    feeKobo: money,
    estimatedDaysMin: int.min(0).max(60).optional().default(1),
    estimatedDaysMax: int.min(0).max(60).optional().default(5),
    isActive: bool.optional().default(true),
    codAllowed: bool.optional().default(true),
  })
  .strict();
export const zoneUpdate = zoneBody.partial().strict();

export const bannerBody = z
  .object({
    imageDesktopUrl: z.string().url().max(1000).nullable().optional(),
    imageMobileUrl: z.string().url().max(1000).nullable().optional(),
    heading: z.string().trim().max(200).optional().default(""),
    subheading: z.string().trim().max(400).optional().default(""),
    buttonText: z.string().trim().max(80).optional().default(""),
    buttonLink: z.string().trim().max(500).optional().default(""),
    sortOrder: int.min(0).max(1000).optional().default(0),
    isActive: bool.optional().default(true),
    startsAt: z.string().datetime().nullable().optional(),
    endsAt: z.string().datetime().nullable().optional(),
  })
  .strict();
export const bannerUpdate = bannerBody.partial().strict();

export const pageBody = z
  .object({
    slug: z.string().trim().regex(/^[a-z0-9-]{2,120}$/),
    title: z.string().trim().min(2).max(200),
    content: z.string().max(100_000).optional().default(""),
    isPublished: bool.optional().default(true),
    metaTitle: z.string().trim().max(200).optional().default(""),
    metaDescription: z.string().trim().max(400).optional().default(""),
  })
  .strict();
export const pageUpdate = pageBody.partial().strict();

export const faqBody = z
  .object({
    question: z.string().trim().min(3).max(400),
    answer: z.string().trim().min(3).max(10_000),
    sortOrder: int.min(0).max(10_000).optional().default(0),
    isActive: bool.optional().default(true),
  })
  .strict();
export const faqUpdate = faqBody.partial().strict();

export const homeSectionBody = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    isEnabled: bool.optional(),
    sortOrder: int.min(0).max(1000).optional(),
  })
  .strict();

export const trustBadgeBody = z
  .object({
    icon: z.string().trim().max(120).nullable().optional(),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(400).nullable().optional(),
    sortOrder: int.min(0).max(10_000).optional().default(0),
    isActive: bool.optional().default(true),
  })
  .strict();
export const trustBadgeUpdate = trustBadgeBody.partial().strict();

export const deletionRequestPatch = z
  .object({ status: z.enum(["open", "done"]) })
  .strict();

// --- Admin: orders / users / settings -------------------------------------
export const orderStatusBody = z
  .object({
    status: z.enum([
      "pending_payment",
      "paid",
      "processing",
      "shipped",
      "out_for_delivery",
      "delivered",
      "cancelled",
      "refunded",
      "failed",
    ]),
    note: z.string().trim().max(2000).optional().default(""),
    notify: bool.optional().default(true),
  })
  .strict();

export const orderNoteBody = z
  .object({ note: z.string().trim().max(2000).optional().default("") })
  .strict();

export const adminUserPatch = z
  .object({
    role: z.enum(["customer", "admin", "super_admin"]).optional(),
    isDisabled: bool.optional(),
  })
  .strict();

export const settingsBody = z
  .object({
    public: z.record(z.any()).optional(),
    private: z.record(z.any()).optional(),
  })
  .strict();

export const newsletterUnsubscribe = z.object({ email: z.string().trim().email() }).strict();
