/**
 * Validation and cleaning of product data for the admin forms and the bulk import.
 * Returns { data, errors }: either a clean product object or a list of readable problems.
 */
const { CATEGORIES } = require('./constants');

// The tags an admin may put on a product.
const PRODUCT_TAGS = ['Bestseller', 'New', 'Trending', 'Vegan', 'Limited'];

// Accept a list or a text split by | or new lines.
const toList = (value, max) => {
  const list = Array.isArray(value)
    ? value
    : typeof value === 'string' ? value.split(/\s*\|\s*|\r?\n/) : [];
  return list.map((item) => String(item).trim()).filter(Boolean).slice(0, max);
};

// Parse a number from text, or NaN.
const toNumber = (value) => {
  if (value === '' || value === undefined || value === null) return NaN;
  return Number(value);
};

// Validate one product (category, price, image, variants with unique SKUs ...) and return the clean version.
const normalizeProduct = (input) => {
  const body = input && typeof input === 'object' ? input : {};
  const errors = [];
  const text = (key, label, max, required = true) => {
    const value = typeof body[key] === 'string' ? body[key].trim() : '';
    if (!value && required) errors.push(`${label} is required`);
    if (value.length > max) errors.push(`${label} is too long`);
    return value;
  };
  const name = text('name', 'Name', 200);
  const brand = text('brand', 'Brand', 100);
  const description = text('description', 'Description', 4000);
  const image = text('image', 'Image', 500);
  if (image && !/^(https?:\/\/|\/)/i.test(image)) errors.push('Image must be a link or a path starting with /');
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  if (!CATEGORIES.includes(category)) errors.push(`Category must be one of: ${CATEGORIES.join(', ')}`);
  const price = toNumber(body.price);
  if (!Number.isFinite(price) || price < 0 || price > 10000000) errors.push('Price must be a number from 0 to 10,000,000');
  let mrp = toNumber(body.mrp);
  if (Number.isNaN(mrp)) mrp = price;
  else if (!Number.isFinite(mrp) || mrp < 0) errors.push('MRP must be a positive number');
  const stockRaw = body.stock === '' || body.stock === undefined ? 0 : toNumber(body.stock);
  if (!Number.isInteger(stockRaw) || stockRaw < 0 || stockRaw > 1000000) errors.push('Stock must be a whole number of 0 or more');

  let variants = [];
  const rawVariants = typeof body.variants === 'string' && body.variants.trim() ? (() => {
    try { return JSON.parse(body.variants); } catch { errors.push('Variants must be valid JSON'); return []; }
  })() : body.variants;
  if (rawVariants !== undefined && rawVariants !== null && rawVariants !== '') {
    if (!Array.isArray(rawVariants)) errors.push('Variants must be a list');
    else {
      variants = rawVariants.map((v) => ({
        sku: String(v?.sku || '').trim(),
        name: String(v?.name || '').slice(0, 80),
        size: String(v?.size || '').slice(0, 40),
        color: String(v?.color || '').slice(0, 40),
        price: v?.price === undefined || v?.price === '' || v?.price === null ? undefined : Number(v.price),
        stock: Number(v?.stock),
      }));
      const skus = variants.map((v) => v.sku);
      if (skus.some((sku) => !sku) || new Set(skus).size !== skus.length) errors.push('Each variant needs a unique SKU');
      if (variants.some((v) => !Number.isInteger(v.stock) || v.stock < 0 || (v.price !== undefined && !(v.price >= 0)))) errors.push('Variant stock and price must be valid numbers');
    }
  }

  const tags = toList(body.tags, 5).filter((t) => PRODUCT_TAGS.includes(t));
  const data = {
    name, brand, description, image, category, price, mrp: Math.max(mrp, price), stock: stockRaw,
    highlights: toList(body.highlights, 8),
    howToUse: typeof body.howToUse === 'string' ? body.howToUse.trim().slice(0, 1500) : '',
    ingredients: typeof body.ingredients === 'string' ? body.ingredients.trim().slice(0, 1500) : '',
    tags, variants,
  };
  if (variants.length) data.stock = variants.reduce((sum, v) => sum + (Number.isInteger(v.stock) ? v.stock : 0), 0);
  return { data, errors };
};

module.exports = { normalizeProduct, toList, PRODUCT_TAGS };
