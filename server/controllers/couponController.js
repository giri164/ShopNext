/**
 * Coupons: customers validate a code at checkout; admins create and manage codes.
 * Types: PERCENT (value is a percentage, optionally capped by maxDiscount), FIXED
 * (a flat rupee amount) and SHIP (free standard delivery).
 */
const Coupon = require('../models/Coupon');
const { httpError } = require('../utils/validation');
const {
  normalizeCode, calculateDiscount, assertUsable, describe,
} = require('../services/couponService');

// POST /api/coupons/validate: check a code against the cart subtotal and return the discount it would give.
const validateCoupon = async (req, res) => {
  const code = normalizeCode(req.body?.code);
  const subtotal = Number(req.body?.subtotal);
  if (!code) {
    res.status(400);
    throw new Error('Coupon code is required');
  }
  if (!Number.isFinite(subtotal) || subtotal < 0) {
    res.status(400);
    throw new Error('Invalid order subtotal');
  }
  const coupon = await Coupon.findOne({ code });
  assertUsable(coupon, subtotal, req.user?._id);
  res.json({
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    freeShipping: coupon.type === 'SHIP',
    description: describe(coupon),
    discount: calculateDiscount(coupon, subtotal),
  });
};

// GET /api/coupons/offers: public, active, unexpired coupons shown on product pages and in the bag.
const listOffers = async (req, res) => {
  const now = new Date();
  const coupons = await Coupon.find({
    active: true,
    isPublic: true,
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
  }).sort({ createdAt: 1 }).lean();
  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    offers: coupons
      .filter((coupon) => coupon.usageLimit == null || coupon.usedCount < coupon.usageLimit)
      .map((coupon) => ({
        code: coupon.code,
        type: coupon.type,
        value: coupon.value,
        minOrderValue: coupon.minOrderValue,
        maxDiscount: coupon.maxDiscount,
        expiresAt: coupon.expiresAt,
        description: describe(coupon),
      })),
  });
};

// GET /api/coupons (admin): every coupon, newest first.
const listCoupons = async (req, res) => {
  res.json({ coupons: await Coupon.find().sort({ createdAt: -1 }).select('-usedBy').lean() });
};

// Empty form fields arrive as ''; treat them as 'no limit' (null).
const optionalNumber = (value) => (value === '' || value === null || value === undefined ? null : Number(value));

// Validate a coupon form. `base` holds the existing values so an update only has to send what changed.
const parseCoupon = (body = {}, base = {}) => {
  const pick = (key, fallback) => (body[key] !== undefined ? body[key] : fallback);
  const data = {
    code: normalizeCode(pick('code', base.code)),
    type: pick('type', base.type),
    value: Number(pick('value', base.value ?? 0)),
    description: String(pick('description', base.description ?? '')).trim().slice(0, 160),
    minOrderValue: Number(pick('minOrderValue', base.minOrderValue ?? 0) || 0),
    maxDiscount: optionalNumber(pick('maxDiscount', base.maxDiscount)),
    usageLimit: optionalNumber(pick('usageLimit', base.usageLimit)),
    expiresAt: pick('expiresAt', base.expiresAt) ? new Date(pick('expiresAt', base.expiresAt)) : null,
    active: pick('active', base.active) !== false,
    isPublic: pick('isPublic', base.isPublic) !== false,
  };
  if (!/^[A-Z0-9_-]{3,20}$/.test(data.code)) throw httpError(400, 'Coupon code must be 3 to 20 letters, numbers, - or _');
  if (!['PERCENT', 'FIXED', 'SHIP'].includes(data.type)) throw httpError(400, 'Invalid coupon fields');
  if (data.type === 'SHIP') data.value = 0;
  if (!Number.isFinite(data.value) || data.value < 0 ||
      (data.type !== 'SHIP' && data.value <= 0) ||
      (data.type === 'PERCENT' && data.value > 100)) {
    throw httpError(400, 'Invalid coupon fields');
  }
  if (!Number.isFinite(data.minOrderValue) || data.minOrderValue < 0 ||
      (data.maxDiscount !== null && (!Number.isFinite(data.maxDiscount) || data.maxDiscount < 0)) ||
      (data.usageLimit !== null && (!Number.isInteger(data.usageLimit) || data.usageLimit < 1))) {
    throw httpError(400, 'Invalid coupon limits');
  }
  if (data.expiresAt && Number.isNaN(data.expiresAt.getTime())) throw httpError(400, 'Invalid coupon expiration date');
  return data;
};

// Run a create/update and turn a duplicate-code database error into a friendly 409.
const saveCoupon = async (operation) => {
  try {
    return await operation();
  } catch (error) {
    if (error.code === 11000) throw httpError(409, 'A coupon with this code already exists');
    throw error;
  }
};

// POST /api/coupons (admin)
const createCoupon = async (req, res) => {
  const data = parseCoupon(req.body);
  res.status(201).json(await saveCoupon(() => Coupon.create(data)));
};

// PUT /api/coupons/:id (admin)
const updateCoupon = async (req, res) => {
  const coupon = await Coupon.findById(req.params.id).lean();
  if (!coupon) throw httpError(404, 'Coupon not found');
  const data = parseCoupon(req.body, coupon);
  const updated = await saveCoupon(() => Coupon.findByIdAndUpdate(coupon._id, data, { returnDocument: 'after', runValidators: true }).select('-usedBy'));
  res.json(updated);
};

// DELETE /api/coupons/:id (admin)
const deleteCoupon = async (req, res) => {
  const removed = await Coupon.findByIdAndDelete(req.params.id);
  if (!removed) throw httpError(404, 'Coupon not found');
  res.json({ message: 'Coupon deleted' });
};

module.exports = {
  validateCoupon, listOffers, listCoupons, createCoupon, updateCoupon, deleteCoupon, calculateDiscount, normalizeCode,
};
