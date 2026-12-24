/**
 * Coupon: a discount code. type PERCENT takes value % off (capped by maxDiscount),
 * FIXED takes a flat amount off, SHIP makes standard delivery free.
 */
const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  type: { type: String, enum: ['PERCENT', 'FIXED', 'SHIP'], required: true },
  value: { type: Number, required: true, min: 0 },
  description: { type: String, trim: true, default: '', maxlength: 160 },
  // Smallest cart subtotal the code applies to.
  minOrderValue: { type: Number, default: 0, min: 0 },
  maxDiscount: { type: Number, default: null, min: 0 },
  // null means unlimited; usedCount counts redemptions.
  usageLimit: { type: Number, default: null, min: 1 },
  usedCount: { type: Number, default: 0, min: 0 },
  expiresAt: { type: Date, default: null },
  active: { type: Boolean, default: true },
  // Public codes are advertised on the site; private ones are only for people who know them.
  isPublic: { type: Boolean, default: true },
  // Users who have redeemed the code (a person can use a code once).
  usedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
}, { timestamps: true });

module.exports = mongoose.model('Coupon', couponSchema);
