/**
 * Public routes mounted at /api: shop configuration, contact form, newsletter.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { getConfig } = require('../controllers/configController');
const { submitContact, subscribe } = require('../controllers/contactController');

const router = express.Router();
const limiter = (limit, message) => rateLimit({
  windowMs: 60 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message },
});

router.get('/config', getConfig);
router.post('/contact', limiter(8, 'Too many messages sent. Please try again later.'), submitContact);
router.post('/newsletter', limiter(15, 'Too many sign-ups. Please try again later.'), subscribe);

module.exports = router;
