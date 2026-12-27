/**
 * Public configuration endpoint (GET /api/config).
 * The website reads delivery fees, return rules, Nest Coins rules, active public
 * coupons and whether Google / Razorpay / the payment sandbox are available.
 * Nothing secret may ever be added here.
 */
const Coupon = require('../models/Coupon');
const { razorpayMode } = require('../utils/razorpayConfig');
const { describe } = require('../services/couponService');
const { publicClientId } = require('../services/googleAuthService');
const {
  FREE_SHIPPING_MIN, SHIPPING_FEE, EXPRESS_FEE, COD_FEE, COD_MAX_AMOUNT, RETURN_DAYS, sandboxPaymentsEnabled,
  COIN_VALUE, COIN_EARN_RATE, COIN_MAX_REDEEM_PCT, RETURN_REASONS, GIFT_WRAP_FEE, REFERRAL_BONUS,
} = require('../utils/constants');

// Public shop settings the browser needs before anybody signs in. Nothing secret belongs here.
const getConfig = async (req, res) => {
  const coupons = await Coupon.find({
    active: true,
    isPublic: true,
    $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
  }).sort({ createdAt: 1 }).limit(6).lean();
  const mode = razorpayMode();
  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    freeShippingMin: FREE_SHIPPING_MIN,
    shippingFee: SHIPPING_FEE,
    expressFee: EXPRESS_FEE,
    codFee: COD_FEE,
    codMax: COD_MAX_AMOUNT,
    returnDays: RETURN_DAYS,
    giftWrapFee: GIFT_WRAP_FEE,
    returnReasons: RETURN_REASONS,
    coins: { value: COIN_VALUE, earnRate: COIN_EARN_RATE, maxRedeemPct: COIN_MAX_REDEEM_PCT },
    sandboxPayments: sandboxPaymentsEnabled(),
    razorpay: Boolean(mode),
    razorpayMode: mode,
    // A Google client id is public by design (it is visible in the page); the secret is never used.
    googleClientId: publicClientId(),
    referralBonus: REFERRAL_BONUS,
    offers: coupons
      .filter((coupon) => coupon.usageLimit == null || coupon.usedCount < coupon.usageLimit)
      .map((coupon) => ({
        code: coupon.code,
        type: coupon.type,
        minOrderValue: coupon.minOrderValue,
        description: describe(coupon),
      })),
  });
};

module.exports = { getConfig };
