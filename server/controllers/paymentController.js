/**
 * NestPay sandbox: a UPI payment simulator used in development, demos and staging.
 * It walks through the same steps as a real UPI collect request (verify the UPI ID,
 * send a request, wait for approval, expire after a few minutes) but never moves
 * money. Every handler calls requireSandbox() first, so in production it is off
 * unless ENABLE_SANDBOX_PAYMENTS=true.
 */
const crypto = require('crypto');
const Order = require('../models/Order');
const { ORDER_STATUS, UPI_REQUEST_MINUTES, sandboxPaymentsEnabled } = require('../utils/constants');
const { findOrderByRef } = require('../services/orderService');
const { httpError } = require('../utils/validation');

// Known UPI handles (the part after @) and the app or bank each belongs to.
const HANDLES = {
  okaxis: 'Google Pay',
  okhdfcbank: 'Google Pay',
  okicici: 'Google Pay',
  oksbi: 'Google Pay (SBI)',
  ybl: 'PhonePe',
  ibl: 'PhonePe',
  axl: 'PhonePe',
  paytm: 'Paytm',
  apl: 'Amazon Pay',
  upi: 'BHIM',
  sbi: 'BHIM (SBI)',
  hdfcbank: 'HDFC Bank',
  icici: 'ICICI Bank',
  axisbank: 'Axis Bank',
  nestpay: 'NestPay test bank',
};

// A UPI ID looks like name@bank.
const VPA_PATTERN = /^[a-z0-9][a-z0-9._-]{1,39}@[a-z][a-z0-9]{1,19}$/;

// Validate a UPI ID and say which app it belongs to.
const checkVpa = (value) => {
  const vpa = String(value || '').trim().toLowerCase();
  if (!VPA_PATTERN.test(vpa)) {
    return { valid: false, vpa, message: 'Enter a valid UPI ID, for example name@okaxis' };
  }
  const app = HANDLES[vpa.split('@')[1]];
  if (!app) return { valid: false, vpa, message: 'We could not verify this UPI handle. Check the part after @.' };
  return { valid: true, vpa, app };
};

// Refuse the request when the sandbox is switched off.
const requireSandbox = (res) => {
  if (!sandboxPaymentsEnabled()) {
    res.status(400);
    throw new Error('Sandbox payments are disabled in production');
  }
};

// Load the order and make sure it belongs to the caller and can still be paid.
const loadPayableOrder = async (req, res) => {
  const order = await findOrderByRef(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Order not found');
  }
  if (!order.user.equals(req.user._id)) {
    res.status(403);
    throw new Error('You can only pay for your own orders');
  }
  return order;
};

// The small object the browser polls: status, expiry and any failure reason.
const upiView = (order) => {
  const upi = order.payment?.upi || {};
  const expired = upi.status === 'AWAITING_APPROVAL' && upi.expiresAt && upi.expiresAt <= new Date();
  return {
    orderStatus: order.status,
    vpa: upi.vpa || '',
    app: upi.app || '',
    status: expired ? 'EXPIRED' : upi.status || 'NONE',
    expiresAt: upi.expiresAt || null,
    failureReason: expired ? 'The payment request timed out' : upi.failureReason || '',
    transactionId: order.payment?.transactionId || '',
  };
};

// POST /api/orders/upi/verify
const verifyVpa = async (req, res) => {
  requireSandbox(res);
  const result = checkVpa(req.body?.upiId);
  res.json(result);
};

// POST /api/orders/:id/upi: send the simulated collect request; the customer then approves or declines.
const startUpi = async (req, res) => {
  requireSandbox(res);
  const order = await loadPayableOrder(req, res);
  if (order.status !== ORDER_STATUS.PENDING_PAYMENT) {
    res.status(400);
    throw new Error(`Order is already ${order.status}`);
  }
  if (order.expiresAt <= new Date()) {
    res.status(400);
    throw new Error('Payment time expired. Please place a new order.');
  }
  const verified = checkVpa(req.body?.upiId);
  if (!verified.valid) throw httpError(400, verified.message);

  const requestedAt = new Date();
  const expiresAt = new Date(Math.min(requestedAt.getTime() + UPI_REQUEST_MINUTES * 60 * 1000, order.expiresAt.getTime()));
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: ORDER_STATUS.PENDING_PAYMENT, expiresAt: { $gt: requestedAt } },
    {
      $set: {
        'payment.upi': {
          vpa: verified.vpa, app: verified.app, status: 'AWAITING_APPROVAL', requestedAt, expiresAt, failureReason: '',
        },
      },
    },
    { returnDocument: 'after' }
  );
  if (!updated) {
    res.status(409);
    throw new Error('Order was already paid, cancelled or expired. Please refresh.');
  }
  res.status(201).json(upiView(updated));
};

// GET /api/orders/:id/upi: polled by the payment page.
const getUpiStatus = async (req, res) => {
  requireSandbox(res);
  const order = await loadPayableOrder(req, res);
  res.json(upiView(order));
};

// POST /api/orders/:id/upi/respond: approve (order becomes paid) or decline (order stays open so the customer can retry).
const respondUpi = async (req, res) => {
  requireSandbox(res);
  const action = String(req.body?.action || '').toLowerCase();
  if (!['approve', 'decline'].includes(action)) {
    res.status(400);
    throw new Error('Action must be approve or decline');
  }
  const order = await loadPayableOrder(req, res);
  const upi = order.payment?.upi;
  if (order.status !== ORDER_STATUS.PENDING_PAYMENT || !upi || upi.status !== 'AWAITING_APPROVAL') {
    res.status(409);
    throw new Error('There is no pending UPI request for this order');
  }
  const now = new Date();
  if (upi.expiresAt <= now) {
    const timedOut = await Order.findOneAndUpdate(
      { _id: order._id, 'payment.upi.status': 'AWAITING_APPROVAL' },
      { $set: { 'payment.upi.status': 'EXPIRED', 'payment.upi.failureReason': 'The payment request timed out' } },
      { returnDocument: 'after' }
    );
    return res.json(upiView(timedOut || order));
  }

  const declinedByBank = /^fail/i.test(upi.vpa);
  if (action === 'decline' || declinedByBank) {
    const reason = action === 'decline'
      ? 'You declined the payment request'
      : 'The bank declined the payment (insufficient funds)';
    const failed = await Order.findOneAndUpdate(
      { _id: order._id, 'payment.upi.status': 'AWAITING_APPROVAL' },
      { $set: { 'payment.upi.status': 'FAILED', 'payment.upi.failureReason': reason } },
      { returnDocument: 'after' }
    );
    return res.json(upiView(failed || order));
  }

  const transactionId = `NP${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const paid = await Order.findOneAndUpdate(
    {
      _id: order._id,
      status: ORDER_STATUS.PENDING_PAYMENT,
      expiresAt: { $gt: now },
      'payment.upi.status': 'AWAITING_APPROVAL',
    },
    {
      $set: {
        status: ORDER_STATUS.PAID,
        'payment.method': 'UPI',
        'payment.status': 'PAID',
        'payment.transactionId': transactionId,
        'payment.paidAt': now,
        'payment.upi.status': 'SUCCESS',
      },
      $push: { statusHistory: { status: ORDER_STATUS.PAID, at: now, note: `Payment received via UPI (${upi.vpa})` } },
    },
    { returnDocument: 'after' }
  );
  if (!paid) {
    res.status(409);
    throw new Error('Order was already paid, cancelled or expired. Please refresh.');
  }
  res.json({ ...upiView(paid), order: paid });
};

module.exports = { HANDLES, checkVpa, verifyVpa, startUpi, getUpiStatus, respondUpi };
