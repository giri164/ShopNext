const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateDiscount } = require('../controllers/couponController');

test('percentage coupon applies and respects max discount', () => {
  const coupon = { type: 'PERCENT', value: 20, maxDiscount: 500 };
  assert.equal(calculateDiscount(coupon, 10000), 500);
});

test('fixed coupon never exceeds subtotal', () => {
  const coupon = { type: 'FIXED', value: 750, maxDiscount: null };
  assert.equal(calculateDiscount(coupon, 500), 500);
});

test('zero subtotal produces no discount', () => {
  const coupon = { type: 'PERCENT', value: 10, maxDiscount: null };
  assert.equal(calculateDiscount(coupon, 0), 0);
});

test('free shipping coupon gives no money off', () => {
  assert.equal(calculateDiscount({ type: 'SHIP', value: 0, maxDiscount: null }, 4000), 0);
});

test('coupon rules reject inactive, expired, used and small orders', () => {
  const { assertUsable } = require('../services/couponService');
  const base = { code: 'X', type: 'FIXED', value: 50, minOrderValue: 500, active: true, usageLimit: null, usedCount: 0, expiresAt: null, usedBy: [] };
  assert.throws(() => assertUsable(null, 900), /not found/);
  assert.throws(() => assertUsable({ ...base, active: false }, 900), /inactive/);
  assert.throws(() => assertUsable({ ...base, expiresAt: new Date(Date.now() - 1000) }, 900), /expired/);
  assert.throws(() => assertUsable({ ...base, usageLimit: 3, usedCount: 3 }, 900), /usage limit/);
  assert.throws(() => assertUsable(base, 499), /Minimum order value is ₹500/);
  const userId = { equals: (other) => other === 'u1' };
  assert.throws(() => assertUsable({ ...base, usedBy: [userId] }, 900, 'u1'), /already used/);
  assert.doesNotThrow(() => assertUsable(base, 500));
});
