/**
 * Route under /api/pincode: delivery check by PIN code (rate limited).
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { checkDelivery } = require('../controllers/pincodeController');

const router = express.Router();

router.get('/:pin', rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many PIN code checks, please wait a minute' } }), checkDelivery);

module.exports = router;
