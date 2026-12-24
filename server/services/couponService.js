/**
 * Coupon rules shared by checkout, the quote and the validate endpoint.
 */
const { httpError } = require('../utils/validation');
const { round2 } = require('../utils/helpers');

// Codes are upper case without spaces.
const normalizeCode = (code) => String(code || '').trim().toUpperCase();

// Rupee discount a coupon gives on a subtotal (SHIP coupons discount delivery, not items).
const calculateDiscount = (coupon, subtotal) => {
  if (coupon.type === 'SHIP') return 0;
  let discount = coupon.type === 'PERCENT' ? subtotal * coupon.value / 100 : coupon.value;
  if (coupon.maxDiscount != null) discount = Math.min(discount, coupon.maxDiscount);
  return round2(Math.min(discount, subtotal));
};

// Throw a clear error if the coupon is inactive, expired, used up, already used by this person or the subtotal is too small.
const assertUsable = (coupon, itemsPrice, userId) => {
  if (!coupon) throw httpError(404, 'Coupon not found');
  if (!coupon.active) throw httpError(400, 'This coupon is inactive');
  if (coupon.expiresAt && coupon.expiresAt <= new Date()) throw httpError(400, 'This coupon has expired');
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
    throw httpError(400, 'This coupon has reached its usage limit');
  }
  if (userId && coupon.usedBy?.some((id) => id.equals(userId))) {
    throw httpError(400, 'You have already used this coupon');
  }
  if (itemsPrice < coupon.minOrderValue) {
    throw httpError(400, `Minimum order value is ₹${coupon.minOrderValue}`);
  }
};

// Human description such as '10% off up to Rs 2,000' for the offers list.
const describe = (coupon) => {
  if (coupon.description) return coupon.description;
  if (coupon.type === 'SHIP') return 'Free standard shipping';
  const off = coupon.type === 'PERCENT' ? `${coupon.value}% off` : `₹${coupon.value} off`;
  const cap = coupon.type === 'PERCENT' && coupon.maxDiscount != null ? ` up to ₹${coupon.maxDiscount}` : '';
  const min = coupon.minOrderValue ? ` on orders above ₹${coupon.minOrderValue}` : '';
  return `${off}${cap}${min}`;
};

module.exports = { normalizeCode, calculateDiscount, assertUsable, describe };
