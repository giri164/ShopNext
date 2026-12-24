/**
 * Routes under /api/orders: quote, place, pay (Razorpay, sandbox, COD), cancel,
 * track, returns, and the admin order management routes. Payment and tracking
 * routes have their own stricter rate limits.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const {
  placeOrder, quoteOrder, payOrder, confirmCod, createRazorpayOrder, verifyRazorpayPayment, cancelOrder, getMyOrders,
  getOrderById, getOrderTracking, trackOrder, getAllOrders, updateOrderStatus, requestReturn, decideReturn,
} = require('../controllers/orderController');
const { verifyVpa, startUpi, getUpiStatus, respondUpi } = require('../controllers/paymentController');
const { protect, admin } = require('../middleware/authMiddleware');

const router = express.Router();

const limiter = (limit, message) => rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message },
});

const paymentLimiter = limiter(20, 'Too many payment attempts, please try again later');
const upiLimiter = limiter(60, 'Too many UPI requests, please try again later');
const trackLimiter = limiter(20, 'Too many tracking attempts, please try again later');

router.get('/track/:id', trackLimiter, getOrderTracking);
router.post('/track', trackLimiter, trackOrder);

router.use(protect);

router.post('/', placeOrder);
router.post('/quote', quoteOrder);
router.post('/upi/verify', upiLimiter, verifyVpa);
router.get('/', admin, getAllOrders);
router.get('/my', getMyOrders);
router.get('/:id', getOrderById);
router.post('/:id/pay', paymentLimiter, payOrder);
router.post('/:id/cod', paymentLimiter, confirmCod);
router.post('/:id/razorpay/create', paymentLimiter, createRazorpayOrder);
router.post('/:id/razorpay/verify', paymentLimiter, verifyRazorpayPayment);
router.post('/:id/upi/collect', upiLimiter, startUpi);
router.get('/:id/upi', upiLimiter, getUpiStatus);
router.post('/:id/upi/respond', upiLimiter, respondUpi);
router.post('/:id/cancel', cancelOrder);
router.post('/:id/return', requestReturn);
router.put('/:id/return', admin, decideReturn);
router.put('/:id/status', admin, updateOrderStatus);

module.exports = router;
