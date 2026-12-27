/**
 * Order operations that several controllers and the expiry job share.
 * Both cancelling and refunding run inside a transaction and use compare-and-set
 * updates, so running them twice (a double click, two jobs) cannot restock twice.
 */
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');
const User = require('../models/User');
const { ORDER_STATUS, PAYMENT_METHODS, PAYMENT_STATUS, RETURN_STATUS } = require('../utils/constants');
const { creditCoins, reverseCoins } = require('./coinService');
const { escapeRegex } = require('../utils/helpers');
const { httpError } = require('../utils/validation');

// Transaction settings: reads see a consistent snapshot and writes wait for a majority of the replica set.
const TXN_OPTIONS = {
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority' },
};

// Cancel an order if it is still in one of `allowedStatuses`: put every item's stock back, return the Nest Coins used and release the coupon use. A paid order's payment becomes REFUNDED, an unpaid one VOID. Returns the cancelled order, or null when it was not cancellable.
const cancelAndRestock = async (orderId, allowedStatuses, { reason = '', note = '' } = {}) => {
  const session = await mongoose.startSession();
  let cancelled = null;
  try {
    await session.withTransaction(async () => {
      cancelled = null;
      const current = await Order.findOne({ _id: orderId, status: { $in: allowedStatuses } }).session(session);
      if (!current) return;
      const isTest = current.payment?.razorpayMode === 'test';
      const refunded = current.payment?.status === 'PAID' && !isTest;
      cancelled = await Order.findOneAndUpdate(
        { _id: orderId, status: current.status },
        {
          $set: {
            status: ORDER_STATUS.CANCELLED,
            cancelReason: String(reason || '').trim().slice(0, 200),
            'payment.status': refunded ? 'REFUNDED' : 'VOID',
          },
          $push: {
            statusHistory: {
              status: ORDER_STATUS.CANCELLED,
              at: new Date(),
              note: isTest ? 'Test order cancelled; no real money was charged.' : (note || (refunded ? 'Order cancelled. Your refund has been initiated.' : 'Order cancelled')),
            },
          },
        },
        { returnDocument: 'after', session }
      );
      if (!cancelled) return;

      for (const item of cancelled.items) {
        if (item.variantSku) {
          await Product.updateOne(
            { _id: item.product, 'variants.sku': item.variantSku },
            { $inc: { 'variants.$.stock': item.qty } },
            { session }
          );
        } else {
          await Product.updateOne({ _id: item.product }, { $inc: { stock: item.qty } }, { session });
        }
      }
      if (cancelled.couponCode) {
        await Coupon.updateOne(
          { code: cancelled.couponCode, usedCount: { $gt: 0 } },
          { $inc: { usedCount: -1 }, $pull: { usedBy: cancelled.user } },
          { session }
        );
      }
      if (cancelled.coinsUsed > 0) {
        await creditCoins(cancelled.user, cancelled.coinsUsed, 'REFUND', cancelled, 'Coins returned for a cancelled order', session);
      }
    }, TXN_OPTIONS);
  } finally {
    await session.endSession();
  }
  return cancelled;
};

// Mark an approved return as refunded: restore stock, return the coins used, take back the coins the order earned and mark the payment refunded.
const refundReturn = async (orderId, adminNote = '') => {
  const session = await mongoose.startSession();
  let refunded = null;
  try {
    await session.withTransaction(async () => {
      refunded = null;
      const now = new Date();
      const current = await Order.findOne({ _id: orderId, 'returnRequest.status': RETURN_STATUS.APPROVED }).session(session);
      if (!current) return;
      const paid = current.payment?.status === 'PAID';
      const set = {
        'returnRequest.status': RETURN_STATUS.REFUNDED,
        'returnRequest.decidedAt': now,
        'returnRequest.refundedAt': now,
        'returnRequest.refundAmount': paid ? current.totalPrice : 0,
      };
      if (adminNote) set['returnRequest.adminNote'] = String(adminNote).trim().slice(0, 300);
      if (paid) set['payment.status'] = 'REFUNDED';
      refunded = await Order.findOneAndUpdate(
        { _id: orderId, 'returnRequest.status': RETURN_STATUS.APPROVED },
        { $set: set },
        { returnDocument: 'after', session }
      );
      if (!refunded) return;
      for (const item of refunded.items) {
        if (item.variantSku) {
          await Product.updateOne(
            { _id: item.product, 'variants.sku': item.variantSku },
            { $inc: { 'variants.$.stock': item.qty } },
            { session }
          );
        } else {
          await Product.updateOne({ _id: item.product }, { $inc: { stock: item.qty } }, { session });
        }
      }
      if (refunded.coinsUsed > 0) {
        await creditCoins(refunded.user, refunded.coinsUsed, 'REFUND', refunded, 'Coins returned for a refunded return', session);
      }
      if (refunded.coinsEarned > 0) {
        await reverseCoins(refunded.user, refunded.coinsEarned, refunded, 'Coins earned on a returned order', session);
      }
    }, TXN_OPTIONS);
  } finally {
    await session.endSession();
  }
  return refunded;
};

// Turn the admin Orders screen filters (status, payment, method, return state, dates, search) into one Mongo filter.
const buildOrderFilter = async (query = {}) => {
  const filter = {};
  if (typeof query.status === 'string' && Object.values(ORDER_STATUS).includes(query.status)) {
    filter.status = query.status;
  }
  if (typeof query.returnStatus === 'string' && Object.values(RETURN_STATUS).includes(query.returnStatus)) {
    filter['returnRequest.status'] = query.returnStatus;
  } else if (query.returnStatus === 'ANY') {
    filter['returnRequest.status'] = { $exists: true };
  }
  if (typeof query.method === 'string' && PAYMENT_METHODS.includes(query.method)) {
    filter['payment.method'] = query.method;
  }
  if (typeof query.paymentStatus === 'string' && PAYMENT_STATUS.includes(query.paymentStatus)) {
    filter['payment.status'] = query.paymentStatus;
  }
  if (query.start || query.end) {
    if (!query.start || !query.end) throw httpError(400, 'Both start and end dates are required');
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const start = new Date(`${query.start}T00:00:00.000Z`);
    const end = new Date(`${query.end}T23:59:59.999Z`);
    if (!datePattern.test(query.start) || !datePattern.test(query.end) ||
        Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
      throw httpError(400, 'Invalid order date range');
    }
    filter.createdAt = { $gte: start, $lte: end };
  }
  if (typeof query.search === 'string' && query.search.trim()) {
    const search = query.search.trim().slice(0, 100);
    const regex = { $regex: escapeRegex(search), $options: 'i' };
    const users = await User.find({ $or: [{ name: regex }, { email: regex }] }).select('_id').limit(500).lean();
    const clauses = [
      { user: { $in: users.map((user) => user._id) } },
      { orderNo: regex },
      { 'shippingAddress.fullName': regex },
      { 'shippingAddress.phone': regex },
    ];
    if (/^[a-f0-9]{24}$/i.test(search)) clauses.push({ _id: new mongoose.Types.ObjectId(search) });
    filter.$or = clauses;
  }
  return filter;
};

// Find an order by its 24-character id or its SN order number.
const findOrderByRef = (ref) => (/^[a-f0-9]{24}$/i.test(String(ref))
  ? Order.findById(ref)
  : Order.findOne({ orderNo: String(ref).trim().toUpperCase() }));

// Quote a CSV value and neutralise spreadsheet formulas (a leading =, +, - or @ would otherwise be executed when the file is opened).
const csvCell = (value) => {
  let text = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// Build the orders CSV export.
const ordersToCsv = (orders) => {
  const header = [
    'Order no', 'Placed at', 'Customer', 'Email', 'Phone', 'City', 'State', 'PIN', 'Items', 'Subtotal', 'Discount',
    'Coupon', 'Shipping', 'COD fee', 'Total', 'Delivery', 'Payment method', 'Payment status', 'Status', 'Coins used', 'Return', 'Gift wrap',
  ];
  const rows = orders.map((order) => [
    order.orderNo || order._id,
    new Date(order.createdAt).toISOString(),
    order.shippingAddress?.fullName || order.user?.name || '',
    order.user?.email || '',
    order.shippingAddress?.phone || '',
    order.shippingAddress?.city || '',
    order.shippingAddress?.state || '',
    order.shippingAddress?.postalCode || '',
    (order.items || []).map((item) => `${item.name} x${item.qty}`).join('; '),
    order.itemsPrice,
    order.discountPrice || 0,
    order.couponCode || '',
    order.shippingPrice,
    order.codFee || 0,
    order.totalPrice,
    order.delivery?.method || 'STANDARD',
    order.payment?.razorpayMode === 'test' ? 'RAZORPAY (TEST)' : (order.payment?.method || ''),
    order.payment?.status || 'PENDING',
    order.status,
    order.coinsUsed || 0,
    order.returnRequest?.status || '',
    order.giftWrap ? (order.giftMessage || 'Yes') : '',
  ]);
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
};

module.exports = { TXN_OPTIONS, cancelAndRestock, refundReturn, buildOrderFilter, findOrderByRef, csvCell, ordersToCsv };
