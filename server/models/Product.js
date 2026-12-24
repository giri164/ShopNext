/**
 * Product: one item in the catalogue.
 * Simple products use `price` and `stock`. Products with options (shade, size,
 * storage) list `variants`, each with its own SKU and stock; the product `stock` is
 * then the sum of the variants.
 */
const mongoose = require('mongoose');
const { CATEGORIES } = require('../utils/constants');

const variantSchema = new mongoose.Schema({
  // Stock keeping unit, unique per product.
  sku: { type: String, required: true, trim: true },
  name: { type: String, trim: true, default: '' },
  size: { type: String, trim: true, default: '' },
  color: { type: String, trim: true, default: '' },
  price: { type: Number, min: 0 },
  stock: { type: Number, required: true, min: 0, default: 0 },
}, { _id: false });

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    brand: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    // Printed price; the discount badge is computed from mrp and price.
    mrp: { type: Number, min: 0 },
    highlights: { type: [String], default: [] },
    howToUse: { type: String, default: '' },
    ingredients: { type: String, default: '' },
    // Badges such as Bestseller, New, Trending, Vegan, Limited.
    tags: { type: [String], default: [] },
    // Path or URL of the picture (illustrations live in /shopnest-products/).
    image: { type: String, required: true },
    category: { type: String, required: true, enum: CATEGORIES },
    stock: { type: Number, required: true, min: 0, default: 0 },
    // Average star rating, recalculated whenever a review is added.
    rating: { type: Number, default: 0 },
    numReviews: { type: Number, default: 0 },
    variants: { type: [variantSchema], default: [] },
  },
  { timestamps: true }
);

// Full-text search; a name match counts more than a brand match.
productSchema.index({ name: 'text', brand: 'text' }, { weights: { name: 5, brand: 2 } });
productSchema.index({ category: 1, createdAt: -1 });
productSchema.index({ brand: 1 });

module.exports = mongoose.model('Product', productSchema);
