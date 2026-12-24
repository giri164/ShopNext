/**
 * Cart: one document per user holding the bag's lines.
 */
const mongoose = require('mongoose');

const cartItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    qty: { type: Number, required: true, min: 1 },
    // Which variant (size / shade) was chosen; empty for simple products.
    variantSku: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const cartSchema = new mongoose.Schema(
  {
    // unique: a user can only have one cart.
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Cart', cartSchema);
