/**
 * Shop-wide constants and environment-driven rules (delivery fees, COD limits,
 * coin rates, return window ...). Keeping them in one file means the API, the
 * checkout maths and the tests all agree on one value.
 */
const CATEGORIES = [
  'Makeup', 'Skincare', 'Haircare', 'Fragrance', 'Bath & Body', "Men's Grooming", 'Wellness',
  'Mobiles', 'Laptops', 'Audio', 'Cameras', 'Watches', 'Apparel', 'Shoes', 'Books',
];

// Every state an order can be in.
const ORDER_STATUS = Object.freeze({
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  PROCESSING: 'PROCESSING',
  PAID: 'PAID',
  PACKED: 'PACKED',
  SHIPPED: 'SHIPPED',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
});

// Statuses that count as sales on the dashboard.
const REVENUE_STATUSES = Object.freeze([
  ORDER_STATUS.PAID,
  ORDER_STATUS.PROCESSING,
  ORDER_STATUS.PACKED,
  ORDER_STATUS.SHIPPED,
  ORDER_STATUS.OUT_FOR_DELIVERY,
  ORDER_STATUS.DELIVERED,
]);

// Accepted payment methods.
const PAYMENT_METHODS = ['RAZORPAY', 'CARD', 'UPI', 'NETBANKING', 'COD'];
const PAYMENT_STATUS = ['PENDING', 'PAID', 'REFUNDED', 'VOID', 'FAILED'];

// Read a non-negative number from an environment value, or use the default.
const money = (value, fallback) => {
  if (value === undefined || value === '') return fallback;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
};

const COD_MAX_AMOUNT = money(process.env.COD_MAX_AMOUNT, 10000);
const COD_FEE = money(process.env.COD_FEE, 29);
const EXPRESS_FEE = money(process.env.EXPRESS_FEE, 99);
const GIFT_WRAP_FEE = money(process.env.GIFT_WRAP_FEE, 49);
const PAYMENT_WINDOW_MINUTES = 15;
const FREE_SHIPPING_MIN = 500;
const SHIPPING_FEE = 40;
const RETURN_DAYS = 7;
const COIN_VALUE = 1;
const COIN_EARN_RATE = Math.min(0.2, money(process.env.COIN_EARN_RATE, 0.02));
const COIN_MAX_REDEEM_PCT = 0.2;
// Nest Coins paid to BOTH people when a referred friend's first order is delivered.
// REFERRAL_BONUS in .env changes it (default 100, capped at 1000); 0 switches the programme off.
const REFERRAL_BONUS = Math.min(1000, Math.floor(money(process.env.REFERRAL_BONUS, 100)));
// Return workflow states.
const RETURN_STATUS = Object.freeze({
  REQUESTED: 'REQUESTED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  REFUNDED: 'REFUNDED',
});
// Reasons a customer can choose when returning an order.
const RETURN_REASONS = Object.freeze([
  'Damaged or defective',
  'Wrong item received',
  'Not as described',
  'Size or fit issue',
  'Quality not as expected',
  'Changed my mind',
  'Other',
]);
// How long a sandbox UPI request stays open.
const UPI_REQUEST_MINUTES = 5;

// The payment simulator is on outside production, and in production only when explicitly allowed.
const sandboxPaymentsEnabled = () =>
  process.env.NODE_ENV !== 'production' || process.env.ENABLE_SANDBOX_PAYMENTS === 'true';

module.exports = {
  CATEGORIES, ORDER_STATUS, REVENUE_STATUSES, PAYMENT_METHODS, PAYMENT_STATUS,
  PAYMENT_WINDOW_MINUTES, FREE_SHIPPING_MIN, SHIPPING_FEE, EXPRESS_FEE, COD_FEE, COD_MAX_AMOUNT, GIFT_WRAP_FEE,
  RETURN_DAYS, UPI_REQUEST_MINUTES, sandboxPaymentsEnabled,
  COIN_VALUE, COIN_EARN_RATE, COIN_MAX_REDEEM_PCT, REFERRAL_BONUS, RETURN_STATUS, RETURN_REASONS,
};
