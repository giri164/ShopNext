/**
 * Browser-side twin of server/utils/productInput.js: validates a product row from the
 * admin form or an imported CSV so the preview can flag problems before upload.
 */
import { CATEGORIES } from "./catalog";

// Columns of the import and export CSV.
export const PRODUCT_COLUMNS = ["name", "brand", "category", "price", "mrp", "stock", "image", "description", "highlights", "tags", "howToUse", "ingredients", "variants"];
export const PRODUCT_TAGS = ["Bestseller", "New", "Trending", "Vegan", "Limited"];
const CATEGORY_NAMES = CATEGORIES.map((c) => c.name);

const toList = (value, max) => {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(/\s*\|\s*|\r?\n/) : [];
  return list.map((item) => String(item).trim()).filter(Boolean).slice(0, max);
};

const toNumber = (value) => (value === "" || value === undefined || value === null ? NaN : Number(value));

// Validate one product and return { data, errors }.
export function normalizeProduct(input) {
  const body = input && typeof input === "object" ? input : {};
  const errors = [];
  const text = (key, label, max) => {
    const value = typeof body[key] === "string" ? body[key].trim() : "";
    if (!value) errors.push(`${label} is required`);
    if (value.length > max) errors.push(`${label} is too long`);
    return value;
  };
  const name = text("name", "Name", 200);
  const brand = text("brand", "Brand", 100);
  const description = text("description", "Description", 4000);
  const image = text("image", "Image", 500);
  if (image && !/^(https?:\/\/|\/)/i.test(image)) errors.push("Image must be a link or a path starting with /");
  const category = typeof body.category === "string" ? body.category.trim() : "";
  if (!CATEGORY_NAMES.includes(category)) errors.push("Category must be one of the 15 store categories");
  const price = toNumber(body.price);
  if (!Number.isFinite(price) || price < 0 || price > 10000000) errors.push("Price must be a number from 0 to 10,000,000");
  let mrp = toNumber(body.mrp);
  if (Number.isNaN(mrp)) mrp = price;
  else if (!Number.isFinite(mrp) || mrp < 0) errors.push("MRP must be a positive number");
  const stock = body.stock === "" || body.stock === undefined ? 0 : toNumber(body.stock);
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) errors.push("Stock must be a whole number of 0 or more");

  let variants = [];
  let rawVariants = body.variants;
  if (typeof rawVariants === "string") {
    if (rawVariants.trim()) {
      try {
        rawVariants = JSON.parse(rawVariants);
      } catch {
        errors.push("Variants must be valid JSON");
        rawVariants = [];
      }
    } else rawVariants = [];
  }
  if (rawVariants !== undefined && rawVariants !== null) {
    if (!Array.isArray(rawVariants)) errors.push("Variants must be a list");
    else {
      variants = rawVariants.map((v) => ({
        sku: String(v?.sku || "").trim(),
        name: String(v?.name || "").slice(0, 80),
        size: String(v?.size || "").slice(0, 40),
        color: String(v?.color || "").slice(0, 40),
        ...(v?.price === undefined || v?.price === "" || v?.price === null ? {} : { price: Number(v.price) }),
        stock: Number(v?.stock),
      }));
      const skus = variants.map((v) => v.sku);
      if (skus.some((sku) => !sku) || new Set(skus).size !== skus.length) errors.push("Each variant needs a unique SKU");
      if (variants.some((v) => !Number.isInteger(v.stock) || v.stock < 0)) errors.push("Variant stock must be a whole number of 0 or more");
    }
  }
  const data = {
    name,
    brand,
    description,
    image,
    category,
    price,
    mrp: Math.max(Number.isFinite(mrp) ? mrp : 0, Number.isFinite(price) ? price : 0),
    stock: variants.length ? variants.reduce((sum, v) => sum + (Number.isInteger(v.stock) ? v.stock : 0), 0) : stock,
    highlights: toList(body.highlights, 8),
    howToUse: typeof body.howToUse === "string" ? body.howToUse.trim().slice(0, 1500) : "",
    ingredients: typeof body.ingredients === "string" ? body.ingredients.trim().slice(0, 1500) : "",
    tags: toList(body.tags, 5).filter((tag) => PRODUCT_TAGS.includes(tag)),
    variants,
  };
  return { data, errors };
}
