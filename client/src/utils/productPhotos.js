/** Resolve catalogue photos even when older database records use stale image paths. */
import catalogueImages from "./productImages.json";

const assetPaths = new Map(Object.values(catalogueImages).map((url) => [url.toLowerCase(), url]));
const base = import.meta.env.BASE_URL || "/";

function withBase(url) {
  if (!url || base === "/" || !url.startsWith("/") || url.startsWith("//") || url.startsWith(base)) return url;
  return base.replace(/\/$/, "") + url;
}

export function bundledProductPhoto(name) {
  const path = catalogueImages[String(name || "").trim().toLowerCase()];
  return path ? withBase(path) : "";
}

// Repair old GitHub Pages prefixes, relative paths and path case for bundled images.
// Valid custom URLs remain supported; ProductImage falls back if the request fails.
export function productPhoto(product = {}) {
  const fallback = bundledProductPhoto(product.name);
  const stored = [product.image, ...(Array.isArray(product.images) ? product.images : [])]
    .find((value) => typeof value === "string" && value.trim());
  if (!stored) return fallback;
  const url = stored.trim().replace(/\\/g, "/");
  if (/^(?:https?:)?\/\/(?:www\.)?picsum\.photos(?:\/|$)/i.test(url) && fallback) return fallback;
  const path = url.match(/(?:^|\/)(shopnest-products\/[^?#]+)/i);
  if (path) {
    let key = "/" + path[1];
    try { key = decodeURIComponent(key); } catch { /* keep the original path */ }
    const known = assetPaths.get(key.toLowerCase());
    return known ? withBase(known) : fallback || withBase(key);
  }
  return withBase(url);
}
