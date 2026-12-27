/** Resolve catalogue photos even when older database records use stale image paths. */
import catalogueImages from "./productImages.json";

const assetPaths = new Map(Object.values(catalogueImages).map((url) => [url.toLowerCase(), url]));
const base = import.meta.env.BASE_URL || "/";

// The original backend seed overwrote named product images with these category
// stock photos. Restore the exact-name local artwork only for known seed URLs;
// custom product photos (including other Unsplash images) keep priority.
const seededPhotoIds = new Set([
  "1524504388940-b1c1722653e1",
  "1596462502278-27bfdc403348",
  "1586495777451-585cacc63f4a",
  "1556228578-8c89e6adf883",
  "1571781926291-c477ebfd024b",
  "1620916566398-39f1143ab7be",
  "1522337360788-8b13dee7a37e",
  "1527799820374-dcf8d9d4a388",
  "1560869713-7d0a29430803",
  "1541643600914-78b084683601",
  "1594035910387-fea47794261f",
  "1592945403244-b3fbafd7f539",
  "1608571423902-eed4a5ad8108",
  "1556228720-195a672e8a03",
  "1608248597279-f99d160bfcbc",
  "1506794778202-cad84cf45f1d",
  "1621607512214-68297480165e",
  "1622287162716-f311baa1a2b8",
  "1505751172876-fa1923c5c528",
  "1547592180-85f173990554",
  "1515377905703-c4788e51af15",
  "1511707171634-5f897ff02aa9",
  "1598327105666-5b89351aff97",
  "1605236453806-6ff36851218e",
  "1496181133206-80ce9b88a853",
  "1517336714731-489689fd1ca8",
  "1588872657578-7efd1f1555ed",
  "1505740420928-5e560c06d30e",
  "1484704849700-f032a568e944",
  "1546435770-a3e426bf472b",
  "1516035069371-29a1b244cc32",
  "1502920917128-1aa500764cbd",
  "1452780212940-6f5c0d14d848",
  "1524592094714-0f0654e20314",
  "1523275335684-37898b6baf30",
  "1539874754764-5a96559165b0",
  "1521572163474-6864f9cf17d4",
  "1483985988355-763728e1935b",
  "1445205170230-053b83016050",
  "1542291026-7eec264c27ff",
  "1549298916-b41d501d3772",
  "1460353581641-37baddab0fa2",
  "1512820790803-83ca734da794",
  "1495446815901-a7297e633e8d",
  "1524995997946-a1c2e315a42f",
]);

function isSeededPhoto(url) {
  try {
    const parsed = new URL(url.startsWith("//") ? "https:" + url : url);
    const id = parsed.pathname.match(/^\/photo-([a-z0-9-]+)$/i)?.[1];
    return parsed.hostname === "images.unsplash.com" && seededPhotoIds.has(id);
  } catch {
    return false;
  }
}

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
  if (fallback && isSeededPhoto(url)) return fallback;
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
