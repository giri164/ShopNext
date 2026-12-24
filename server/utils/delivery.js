/**
 * Delivery and price calculation shared by quote, order placement and Cash on Delivery.
 * The client has a mirror of the same rules (client/src/utils/delivery.js) so the
 * page can show instant totals; the server result is the one that is charged.
 */
const {
  FREE_SHIPPING_MIN, SHIPPING_FEE, EXPRESS_FEE, COD_FEE, COD_MAX_AMOUNT,
} = require('./constants');
const { round2 } = require('./helpers');
const { httpError } = require('./validation');

// PIN code prefixes of island territories: very long delivery, no Express and no Cash on Delivery.
const NO_COD_PREFIXES = ['744', '6825'];
// PIN code prefixes of metro cities, which get the fastest windows.
const METRO_PREFIXES = ['110', '400', '401', '411', '500', '560', '600', '700', '380', '122', '201'];
// Delivery windows in working days [fastest, slowest] for each zone and method (null = not offered).
const RANGES = {
  remote: { standard: [8, 12], express: null },
  metro: { standard: [2, 4], express: [1, 2] },
  other: { standard: [3, 6], express: [2, 3] },
};

// Add working days to a date, skipping Sundays.
const addBusinessDays = (days, from = new Date()) => {
  const date = new Date(from);
  let added = 0;
  while (added < days) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() !== 0) added += 1;
  }
  return date;
};

// Turn a [min, max] day range into dates.
const toWindow = (range) => (range ? {
  minDays: range[0],
  maxDays: range[1],
  from: addBusinessDays(range[0]).toISOString(),
  to: addBusinessDays(range[1]).toISOString(),
} : null);

// What delivery options a PIN code gets (Standard/Express windows, remote or not).
const deliveryOptions = (pin) => {
  const valid = typeof pin === 'string' && /^[1-9]\d{5}$/.test(pin.trim());
  const code = valid ? pin.trim() : '';
  const remote = valid && NO_COD_PREFIXES.some((prefix) => code.startsWith(prefix));
  const metro = valid && !remote && METRO_PREFIXES.some((prefix) => code.startsWith(prefix));
  const ranges = RANGES[remote ? 'remote' : metro ? 'metro' : 'other'];
  return {
    pincode: code,
    remote,
    metro,
    codAvailable: !remote,
    standard: toWindow(ranges.standard),
    express: toWindow(ranges.express),
  };
};

// Only STANDARD and EXPRESS exist; anything else means STANDARD.
const normalizeDelivery = (value) => (String(value || '').toUpperCase() === 'EXPRESS' ? 'EXPRESS' : 'STANDARD');

// Express costs EXPRESS_FEE. Standard is free from FREE_SHIPPING_MIN, or with a free-delivery coupon, otherwise SHIPPING_FEE.
const shippingCharge = (itemsPrice, delivery, freeShipping = false) => {
  if (delivery === 'EXPRESS') return EXPRESS_FEE;
  return freeShipping || itemsPrice >= FREE_SHIPPING_MIN ? 0 : SHIPPING_FEE;
};

// Is Cash on Delivery allowed for this amount and PIN code?
const codCheck = (amount, pin) => {
  if (pin && deliveryOptions(pin).remote) {
    return { ok: false, reason: 'Cash on Delivery is not available for this PIN code. Please pay online.' };
  }
  if (amount > COD_MAX_AMOUNT) {
    return {
      ok: false,
      reason: `Cash on Delivery is available for orders up to ₹${COD_MAX_AMOUNT.toLocaleString('en-IN')}. Please pay online.`,
    };
  }
  return { ok: true, reason: '' };
};

// The complete price breakdown: items, discount, coins, gift wrap, delivery, COD fee and total.
const priceOrder = ({ itemsPrice, discount = 0, coinDiscount = 0, giftFee = 0, freeShipping = false, delivery = 'STANDARD', method = '', pin = '' }) => {
  const options = deliveryOptions(pin);
  if (delivery === 'EXPRESS' && !options.express) {
    throw httpError(400, 'Express delivery is not available for this PIN code');
  }
  const shipping = shippingCharge(itemsPrice, delivery, freeShipping);
  const codFee = method === 'COD' ? COD_FEE : 0;
  const total = round2(itemsPrice - discount - coinDiscount + shipping + codFee + giftFee);
  return {
    itemsPrice: round2(itemsPrice),
    discount: round2(discount),
    coinDiscount: round2(coinDiscount),
    giftFee: round2(giftFee),
    shipping,
    codFee,
    total,
    options,
    window: delivery === 'EXPRESS' ? options.express : options.standard,
  };
};

module.exports = {
  NO_COD_PREFIXES, METRO_PREFIXES, addBusinessDays, deliveryOptions, normalizeDelivery,
  shippingCharge, codCheck, priceOrder,
};
