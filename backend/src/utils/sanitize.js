import sanitizeHtml from "sanitize-html";

/**
 * Strict allowlist for rich text stored from the admin. Product descriptions
 * and pages are sanitized here before storage; the frontend renders them only
 * inside designated rich-text containers.
 */
const RICH_TEXT_OPTIONS = {
  allowedTags: [
    "p", "br", "strong", "b", "em", "i", "u", "s",
    "ul", "ol", "li", "h2", "h3", "h4", "blockquote", "a",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", {
      rel: "noopener noreferrer",
      target: "_blank",
    }),
    b: "strong",
    i: "em",
  },
  disallowedTagsMode: "discard",
};

export function sanitizeRichText(dirty) {
  if (dirty == null) return "";
  return sanitizeHtml(String(dirty), RICH_TEXT_OPTIONS);
}

/** Plain text: strip all tags, collapse whitespace. */
export function sanitizePlainText(dirty) {
  if (dirty == null) return "";
  return sanitizeHtml(String(dirty), { allowedTags: [], allowedAttributes: {} }).trim();
}

/** Escape all HTML entities (for email templates and safe output). */
export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Escape `%` and `_` for Postgres ILIKE patterns (parameterized). */
export function escapeLike(term) {
  return String(term).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Build a URL-safe slug. */
export function slugify(input) {
  return String(input)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
