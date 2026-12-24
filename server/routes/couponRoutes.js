/**
 * Routes under /api/coupons: customers validate codes (rate limited); admins manage them.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { protect, optionalProtect, admin } = require('../middleware/authMiddleware');
const {
  validateCoupon, listOffers, listCoupons, createCoupon, updateCoupon, deleteCoupon,
} = require('../controllers/couponController');

const router = express.Router();
const couponLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many coupon attempts, please try again later' },
});
router.get('/offers', listOffers);
router.post('/validate', couponLimiter, optionalProtect, validateCoupon);
router.get('/', protect, admin, listCoupons);
router.post('/', protect, admin, createCoupon);
router.put('/:id', protect, admin, updateCoupon);
router.delete('/:id', protect, admin, deleteCoupon);

module.exports = router;
