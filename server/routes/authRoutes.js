/**
 * Routes under /api/auth: register, verify email, log in (password, email code,
 * Google), forgot/reset password and the current user. Each sensitive route has its
 * own rate limit on top of the global one.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const {
  register, verifyEmail, resendOtp, login, requestLoginOtp, verifyLoginOtp, googleLogin,
  forgotPassword, resetPassword, getMe,
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

// Small helper that builds a per-IP rate limiter: `limit` requests per `minutes`.
const limiter = (limit, minutes = 15) => rateLimit({
  windowMs: minutes * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: `Too many attempts, please try again in ${minutes} minutes` },
});

const passwordLimiter = limiter(20);
const otpSendLimiter = limiter(8);
const otpCheckLimiter = limiter(30);
// Google sign-in only costs a signature check, but still deserves a cap against abuse.
const googleLimiter = limiter(30);

router.post('/register', otpSendLimiter, register);
router.post('/verify-email', otpCheckLimiter, verifyEmail);
router.post('/resend-otp', otpSendLimiter, resendOtp);
router.post('/login', passwordLimiter, login);
router.post('/google', googleLimiter, googleLogin);
router.post('/login-otp', otpSendLimiter, requestLoginOtp);
router.post('/login-otp/verify', otpCheckLimiter, verifyLoginOtp);
router.post('/forgot-password', otpSendLimiter, forgotPassword);
router.post('/reset-password', otpCheckLimiter, resetPassword);
router.get('/me', protect, getMe);

module.exports = router;
