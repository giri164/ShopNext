/**
 * Order controller: the heart of the shop.
 *
 * Life of an order
 *   1. quoteOrder   : price the cart (delivery, coupon, coins, gift wrap) without changing anything.
 *   2. placeOrder   : inside ONE database transaction, reserve stock, create the order as
 *                     PENDING_PAYMENT and empty the cart. If any item cannot be reserved, nothing happens.
 *   3. pay          : Razorpay (verifyRazorpayPayment), the sandbox (payOrder / paymentController)
 *                     or Cash on Delivery (confirmCod). Unpaid orders expire after 15 minutes and the
 *                     expired-order job releases the stock.
 *   4. admin moves it: PROCESSING -> PACKED -> SHIPPED -> OUT_FOR_DELIVERY -> DELIVERED (updateOrderStatus).
 *   5. after delivery: Nest Coins are credited, the referral bonus may be paid, and a return can be
 *                     requested within RETURN_DAYS (requestReturn / decideReturn).
 *
 * Money is rounded to 2 decimals and every status change is written to statusHistory so
 * customers and admins see the same timeline.
 */
const crypto = require('crypto');
const mongoose = require('mongoose');
const Razorpay = require('razorpay');
const { razorpayMode, testAccountAllowed, validSignature, capturedPaymentMatches } = require('../utils/razorpayConfig');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const Coupon = require('../models/Coupon');
const User = require('../models/User');
const {
  TXN_OPTIONS, cancelAndRestock, refundReturn, buildOrderFilter, findOrderByRef,
} = require('../services/orderService');
const {
  COIN_VALUE, COIN_EARN_RATE, maxRedeemable, earnFor, debitCoins, creditCoins,
} = require('../services/coinService');
const { rewardReferral } = require('../services/referralService');
const { assertUsable, calculateDiscount, normalizeCode } = require('../services/couponService');
const {
  ORDER_STATUS, PAYMENT_METHODS, PAYMENT_WINDOW_MINUTES, FREE_SHIPPING_MIN, COD_FEE, COD_MAX_AMOUNT,
  sandboxPaymentsEnabled, GIFT_WRAP_FEE, RETURN_DAYS, RETURN_STATUS, RETURN_REASONS,
} = require('../utils/constants');
const {
  priceOrder, deliveryOptions, normalizeDelivery, codCheck,
} = require('../utils/delivery');
const { round2, parsePagination } = require('../utils/helpers');
const { sendOrderEmail } = require('../services/emailService');
const { normalizePhone, checkPincode, httpError } = require('../utils/validation');

// Send an order email in the background. A mail failure is logged but never breaks the request.
const notify = (to, name, order, heading) => {
  if (!to || !order) return;
  sendOrderEmail(to, name, order, heading).catch((error) => console.error('Order email failed:', error.message));
};

const {
  PENDING_PAYMENT, PAYMENT_FAILED, PAID, PROCESSING, PACKED, SHIPPED, OUT_FOR_DELIVERY, DELIVERED,
} = ORDER_STATUS;

// The only status changes an admin may make. Anything else is rejected, so an order cannot skip steps or go backwards.
const ALLOWED_NEXT = {
  [PAID]: [PROCESSING],
  [PROCESSING]: [PACKED, SHIPPED],
  [PACKED]: [SHIPPED],
  [SHIPPED]: [OUT_FOR_DELIVERY, DELIVERED],
  [OUT_FOR_DELIVERY]: [DELIVERED],
};

// Default timeline text for each status when the admin does not type a note.
const STATUS_NOTES = {
  [PROCESSING]: 'Order confirmed',
  [PACKED]: 'Packed and ready to ship',
  [SHIPPED]: 'Shipped with our delivery partner',
  [OUT_FOR_DELIVERY]: 'Out for delivery today',
  [DELIVERED]: 'Delivered',
};

// Only the customer who placed an order, or an admin, may see or change it.
const assertOwnerOrAdmin = (order, user, res) => {
  if (!user.isAdmin && !order.user.equals(user._id)) {
    res.status(403);
    throw new Error('You can only access your own orders');
  }
};

// Load an order by id or by order number (SN12345678); 404 when it does not exist.
const loadOrder = async (req, res) => {
  const order = await findOrderByRef(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Order not found');
  }
  return order;
};

// Create the Razorpay client from the environment keys, or explain what is missing.
const getRazorpay = () => new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID.trim(),
  key_secret: process.env.RAZORPAY_KEY_SECRET.trim(),
});

const requireRazorpay = (user) => {
  const mode = razorpayMode();
  if (!mode) throw httpError(503, 'Razorpay is unavailable. Contact support.');
  if (mode === 'test' && !testAccountAllowed(user)) {
    throw httpError(403, 'Razorpay Test Mode is restricted to authorized test accounts.');
  }
  return mode;
};

// A friendly order number such as SN48213907. Retries on the rare collision.
const generateOrderNo = async (session) => {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const orderNo = `SN${crypto.randomInt(10000000, 100000000)}`;
    if (!(await Order.exists({ orderNo }).session(session))) return orderNo;
  }
  return `SN${Date.now()}`;
};

// POST /api/orders/:id/razorpay: create the payment on Razorpay's side for a pending order.
const createRazorpayOrder = async (req, res) => {
  const mode = requireRazorpay(req.user);
  const order = await loadOrder(req, res);
  if (!order.user.equals(req.user._id)) {
    res.status(403);
    throw new Error('You can only pay for your own orders');
  }
  if (order.status !== PENDING_PAYMENT) {
    res.status(400);
    throw new Error(`Order is already ${order.status}`);
  }
  if (order.expiresAt <= new Date()) {
    res.status(400);
    throw new Error('Payment time expired. Please place a new order.');
  }

  const amount = Math.round(order.totalPrice * 100);
  if (!Number.isFinite(amount) || amount < 100) {
    res.status(400);
    throw new Error('Razorpay minimum payment amount is 100 paise');
  }

  let razorpayOrder;
  try {
    const razorpay = getRazorpay();
    razorpayOrder = await razorpay.orders.create({
      amount,
      currency: 'INR',
      receipt: `order_${order._id}`,
      notes: { orderId: String(order._id), userId: String(req.user._id) },
    });
  } catch (err) {
    const statusCode = err.statusCode || err.status;
    if (statusCode === 401) {
      throw httpError(502, 'Razorpay gateway authentication failed. Contact support.');
    }
    throw httpError(502, 'Unable to create Razorpay order. Please retry.');
  }
  if (!razorpayOrder?.id || razorpayOrder.amount !== amount || razorpayOrder.currency !== 'INR') {
    throw httpError(502, 'Razorpay returned an invalid order.');
  }
  const saved = await Order.updateOne(
    { _id: order._id, status: PENDING_PAYMENT, expiresAt: { $gt: new Date() } },
    { $set: { 'payment.razorpayOrderId': razorpayOrder.id, 'payment.razorpayOrderMode': mode } }
  );
  if (!saved.matchedCount) throw httpError(409, 'Order changed or expired. Please refresh.');

  res.json({
    keyId: process.env.RAZORPAY_KEY_ID.trim(),
    mode,
    razorpayOrderId: razorpayOrder.id,
    amount: razorpayOrder.amount,
    currency: razorpayOrder.currency,
  });
};

// POST /api/orders/:id/verify: check Razorpay's signature (HMAC with our secret) before marking the order paid. Never trust the browser's claim of payment.
const verifyRazorpayPayment = async (req, res) => {
  const mode = requireRazorpay(req.user);
  const { razorpay_payment_id: paymentId, razorpay_order_id: razorpayOrderId, razorpay_signature: signature } = req.body || {};
  if (!paymentId || !razorpayOrderId || !signature) {
    res.status(400);
    throw new Error('Missing Razorpay payment details');
  }
  const order = await loadOrder(req, res);
  if (!order.user.equals(req.user._id)) {
    res.status(403);
    throw new Error('You can only verify your own payment');
  }
  if (order.payment?.razorpayOrderId !== razorpayOrderId || order.payment?.razorpayOrderMode !== mode) {
    res.status(400);
    throw new Error('Razorpay order does not belong to this order');
  }

  if (!validSignature(razorpayOrderId, paymentId, signature, process.env.RAZORPAY_KEY_SECRET.trim())) {
    res.status(400);
    throw new Error('Razorpay payment verification failed');
  }

  // A valid signature proves the gateway response, not that funds were captured.
  // Verify the payment against the original server-priced INR order.
  if (order.status === PAID && order.payment?.transactionId === paymentId && order.payment?.razorpayMode === mode) return res.json(order);
  let gatewayPayment;
  try {
    gatewayPayment = await getRazorpay().payments.fetch(paymentId);
  } catch {
    throw httpError(502, 'Could not confirm Razorpay payment with the gateway.');
  }
  if (!capturedPaymentMatches(gatewayPayment, razorpayOrderId, paymentId, Math.round(order.totalPrice * 100))) {
    throw httpError(409, 'Razorpay payment is not confirmed as captured for this order.');
  }

  const now = new Date();
  const paid = await Order.findOneAndUpdate(
    { _id: order._id, status: PENDING_PAYMENT, expiresAt: { $gt: now }, 'payment.razorpayOrderId': razorpayOrderId, 'payment.razorpayOrderMode': mode },
    {
      $set: {
        status: PAID,
        'payment.method': 'RAZORPAY',
        'payment.razorpayMode': mode,
        'payment.status': 'PAID',
        'payment.transactionId': paymentId,
        'payment.paidAt': now,
      },
      $push: { statusHistory: { status: PAID, at: now, note: mode === 'test' ? 'Razorpay TEST payment verified. No money charged; do not ship.' : 'Payment received via Razorpay' } },
    },
    { returnDocument: 'after' }
  );
  if (!paid) {
    res.status(409);
    throw new Error('Order was already paid, cancelled or expired.');
  }
  // Never send a real order confirmation for a simulated payment.
  if (mode === 'live') notify(req.user.email, req.user.name, paid, 'Payment received – your order is confirmed');
  res.json(paid);
};

// Validate the shipping address from the request; Indian mobile numbers and PIN codes are checked strictly.
const readAddress = (body) => {
  const addr = (body || {}).shippingAddress || {};
  const fields = ['fullName', 'phone', 'address', 'city', 'postalCode', 'country'];
  if (fields.some((f) => typeof addr[f] !== 'string' || !addr[f].trim())) {
    throw httpError(400, 'Full shipping address is required (address, city, postalCode, country)');
  }
  const shippingAddress = Object.fromEntries(fields.map((f) => [f, addr[f].trim()]));
  shippingAddress.landmark = typeof addr.landmark === 'string' ? addr.landmark.trim().slice(0, 120) : '';
  shippingAddress.state = typeof addr.state === 'string' ? addr.state.trim().slice(0, 80) : '';
  if (shippingAddress.country.toLowerCase() === 'india') {
    shippingAddress.phone = normalizePhone(shippingAddress.phone, { required: true });
    shippingAddress.postalCode = checkPincode(shippingAddress.postalCode);
  }
  return shippingAddress;
};

/**
 * POST /api/orders
 * Transactional checkout. For every cart line the stock is decremented with a conditional update (stock >= qty), so two shoppers cannot both buy the last unit. Coupons, Nest Coins and gift wrap are applied, then the order is created and the cart emptied. Any failure rolls everything back.
 */
const placeOrder = async (req, res) => {
  const couponCode = normalizeCode((req.body || {}).couponCode);
  const delivery = normalizeDelivery((req.body || {}).delivery);
  const shippingAddress = readAddress(req.body);
  if (delivery === 'EXPRESS' && !deliveryOptions(shippingAddress.postalCode).express) {
    res.status(400);
    throw new Error('Express delivery is not available for this PIN code');
  }

  const session = await mongoose.startSession();
  let order;
  try {
    // Everything inside this callback is ONE transaction: if any line throws (out of stock, bad coupon ...) MongoDB rolls back every change, so a failed order never leaves stock reserved.
    await session.withTransaction(async () => {
      const cart = await Cart.findOne({ user: req.user._id }).session(session);
      if (!cart || cart.items.length === 0) {
        res.status(400);
        throw new Error('Cart is empty');
      }

      const items = [];
      let itemsPrice = 0;

      for (const item of cart.items) {
        let product;
        let unitPrice;
        let variantName = '';
        // Reserve stock atomically. The filter demands stock >= qty and the decrement happens in the same operation, so two shoppers can never both take the last unit. Variants (shade, size) keep their own stock.
        if (item.variantSku) {
          product = await Product.findOneAndUpdate(
            { _id: item.product, 'variants.sku': item.variantSku, 'variants.stock': { $gte: item.qty } },
            { $inc: { 'variants.$.stock': -item.qty } },
            { returnDocument: 'after', session }
          );
          if (product) {
            const variant = product.variants.find((v) => v.sku === item.variantSku);
            unitPrice = variant?.price ?? product.price;
            variantName = variant?.name || `${variant?.color || ''} ${variant?.size || ''}`.trim();
          }
        } else {
          product = await Product.findOneAndUpdate(
            { _id: item.product, stock: { $gte: item.qty } },
            { $inc: { stock: -item.qty } },
            { returnDocument: 'after', session }
          );
          unitPrice = product?.price;
        }

        if (!product) {
          const current = await Product.findById(item.product).session(session);
          res.status(409);
          if (item.variantSku && current) {
            const variant = current.variants.find((v) => v.sku === item.variantSku);
            throw new Error(variant ? `Only ${variant.stock} available for ${current.name}.` : 'This variant is no longer available.');
          }
          throw new Error(current
            ? `Only ${current.stock} left of ${current.name}. Please update your cart.`
            : 'A product in your cart is no longer available');
        }

        items.push({
          product: product._id,
          name: product.name,
          image: product.image,
          price: unitPrice,
          mrp: product.mrp || 0,
          qty: item.qty,
          variantSku: item.variantSku || '',
          variantName,
        });
        itemsPrice += unitPrice * item.qty;
      }

      itemsPrice = round2(itemsPrice);
      let discountPrice = 0;
      let freeShipping = false;
      if (couponCode) {
        const coupon = await Coupon.findOne({ code: couponCode }).session(session);
        try {
          assertUsable(coupon, itemsPrice, req.user._id);
        } catch (error) {
          throw httpError(400, error.message === 'Coupon not found' ? 'Coupon is invalid or inactive' : error.message);
        }
        discountPrice = calculateDiscount(coupon, itemsPrice);
        freeShipping = coupon.type === 'SHIP';
        // Consume the coupon with one conditional update (still active, not yet used by this person, under its usage limit) so parallel orders cannot overspend a limited coupon.
        const consumed = await Coupon.findOneAndUpdate(
          {
            _id: coupon._id,
            active: true,
            usedBy: { $ne: req.user._id },
            $or: [
              { usageLimit: null },
              { $expr: { $lt: ['$usedCount', '$usageLimit'] } },
            ],
          },
          { $inc: { usedCount: 1 }, $addToSet: { usedBy: req.user._id } },
          { session }
        );
        if (!consumed) { res.status(409); throw new Error('Coupon could not be applied'); }
      }
      const orderNo = await generateOrderNo(session);
      let coinsUsed = 0;
      if ((req.body || {}).useCoins === true) {
        const owner = await User.findById(req.user._id).select('coins').session(session);
        coinsUsed = maxRedeemable({ balance: owner?.coins || 0, itemsPrice, discount: discountPrice });
        if (coinsUsed > 0) {
          const debited = await debitCoins(req.user._id, coinsUsed, 'REDEEM', orderNo, 'Used on a new order', session);
          if (!debited) throw httpError(409, 'Your coin balance changed. Please try again.');
        }
      }
      const coinDiscount = coinsUsed * COIN_VALUE;
      const giftWrap = (req.body || {}).giftWrap === true;
      const giftFee = giftWrap ? GIFT_WRAP_FEE : 0;
      const giftMessage = giftWrap && typeof (req.body || {}).giftMessage === 'string' ? req.body.giftMessage.trim().slice(0, 200) : '';
      const priced = priceOrder({
        itemsPrice, discount: discountPrice, coinDiscount, giftFee, freeShipping, delivery, pin: shippingAddress.postalCode,
      });
      const now = new Date();

      [order] = await Order.create([{
        orderNo,
        user: req.user._id,
        items,
        shippingAddress,
        itemsPrice,
        shippingPrice: priced.shipping,
        discountPrice,
        couponCode,
        coinsUsed,
        coinDiscount,
        giftWrap,
        giftFee,
        giftMessage,
        totalPrice: priced.total,
        delivery: { method: delivery, from: priced.window?.from, to: priced.window?.to },
        status: PENDING_PAYMENT,
        statusHistory: [{ status: PENDING_PAYMENT, at: now, note: 'Order placed. Waiting for payment.' }],
        expiresAt: new Date(now.getTime() + PAYMENT_WINDOW_MINUTES * 60 * 1000),
      }], { session });

      cart.items = [];
      await cart.save({ session });
    }, TXN_OPTIONS);
  } finally {
    await session.endSession();
  }

  res.status(201).json(order);
};

// POST /api/orders/quote: the price breakdown the checkout page shows before the customer commits. Read only.
const quoteOrder = async (req, res) => {
  const body = req.body || {};
  const cart = await Cart.findOne({ user: req.user._id }).populate('items.product', 'price mrp variants').lean();
  const lines = (cart?.items || []).filter((item) => item.product);
  if (!lines.length) {
    res.status(400);
    throw new Error('Cart is empty');
  }

  let itemsPrice = 0;
  let mrpTotal = 0;
  for (const line of lines) {
    const variant = line.variantSku ? line.product.variants?.find((v) => v.sku === line.variantSku) : null;
    const unit = variant?.price ?? line.product.price;
    itemsPrice += unit * line.qty;
    mrpTotal += Math.max(line.product.mrp || 0, unit) * line.qty;
  }
  itemsPrice = round2(itemsPrice);

  const pin = typeof body.pincode === 'string' && /^[1-9]\d{5}$/.test(body.pincode.trim()) ? body.pincode.trim() : '';
  const options = deliveryOptions(pin);
  let delivery = normalizeDelivery(body.delivery);
  let deliveryError = '';
  if (delivery === 'EXPRESS' && !options.express) {
    delivery = 'STANDARD';
    deliveryError = 'Express delivery is not available for this PIN code';
  }

  let discount = 0;
  let freeShipping = false;
  let couponError = '';
  let appliedCode = '';
  const code = normalizeCode(body.couponCode);
  if (code) {
    try {
      const coupon = await Coupon.findOne({ code });
      assertUsable(coupon, itemsPrice, req.user._id);
      discount = calculateDiscount(coupon, itemsPrice);
      freeShipping = coupon.type === 'SHIP';
      appliedCode = coupon.code;
    } catch (error) {
      couponError = error.message;
    }
  }

  const owner = await User.findById(req.user._id).select('coins').lean();
  const balance = Math.max(0, Math.floor(owner?.coins || 0));
  const usable = maxRedeemable({ balance, itemsPrice, discount });
  const applied = body.useCoins === true ? usable : 0;
  const coinDiscount = applied * COIN_VALUE;

  const giftFee = body.giftWrap === true ? GIFT_WRAP_FEE : 0;
  const method = String(body.method || '').toUpperCase();
  const priced = priceOrder({
    itemsPrice, discount, coinDiscount, giftFee, freeShipping, delivery, method: method === 'COD' ? 'COD' : '', pin,
  });
  const baseTotal = round2(itemsPrice - discount - coinDiscount + priced.shipping + giftFee);
  const cod = codCheck(baseTotal, pin);

  res.json({
    itemsPrice,
    discount,
    couponCode: appliedCode,
    couponError,
    freeShipping,
    coinDiscount,
    giftFee,
    coins: {
      balance,
      usable,
      applied,
      earn: earnFor({ itemsPrice, discountPrice: discount, coinDiscount }),
      rate: COIN_EARN_RATE,
    },
    shipping: priced.shipping,
    codFee: priced.codFee,
    total: priced.total,
    delivery,
    deliveryError,
    options,
    savings: round2(Math.max(0, mrpTotal - itemsPrice) + discount + coinDiscount),
    freeShippingMin: FREE_SHIPPING_MIN,
    freeShipRemaining: Math.max(0, round2(FREE_SHIPPING_MIN - itemsPrice)),
    cod: { available: cod.ok, reason: cod.reason, fee: COD_FEE, max: COD_MAX_AMOUNT },
  });
};

// POST /api/orders/:id/pay: sandbox card/UPI payment. Disabled in production unless ENABLE_SANDBOX_PAYMENTS=true; never moves real money.
const payOrder = async (req, res) => {
  const { method = 'CARD', simulateFailure = false } = req.body || {};
  if (!sandboxPaymentsEnabled()) {
    res.status(400);
    throw new Error('Mock payments are disabled in production');
  }
  if (!PAYMENT_METHODS.includes(method)) {
    res.status(400);
    throw new Error(`Payment method must be one of: ${PAYMENT_METHODS.join(', ')}`);
  }

  const order = await loadOrder(req, res);
  if (!order.user.equals(req.user._id)) {
    res.status(403);
    throw new Error('You can only pay for your own orders');
  }
  if (order.status !== PENDING_PAYMENT) {
    res.status(400);
    throw new Error(`Order is already ${order.status}`);
  }
  if (order.expiresAt <= new Date()) {
    res.status(400);
    throw new Error('Payment time expired. This order will be cancelled. Please order again.');
  }

  if (simulateFailure) {
    res.status(402);
    throw new Error('Payment failed. Please try again.');
  }
  const transactionId = `TXN_${crypto.randomUUID()}`;

  const now = new Date();
  const paid = await Order.findOneAndUpdate(
    { _id: order._id, status: PENDING_PAYMENT, expiresAt: { $gt: now } },
    {
      $set: {
        status: PAID,
        'payment.method': method,
        'payment.status': 'PAID',
        'payment.transactionId': transactionId,
        'payment.paidAt': now,
      },
      $push: { statusHistory: { status: PAID, at: now, note: `Payment received via ${method}` } },
    },
    { returnDocument: 'after' }
  );
  if (!paid) {
    res.status(409);
    throw new Error('Order was already paid, cancelled or expired. Please refresh.');
  }

  notify(req.user.email, req.user.name, paid, 'Payment received – your order is confirmed');
  res.json(paid);
};

// POST /api/orders/:id/cod: confirm a Cash on Delivery order. Adds the COD fee, checks the amount limit and that the PIN code allows COD.
const confirmCod = async (req, res) => {
  const order = await loadOrder(req, res);
  if (!order.user.equals(req.user._id)) {
    res.status(403);
    throw new Error('You can only confirm your own orders');
  }
  if (order.status !== PENDING_PAYMENT || order.expiresAt <= new Date()) {
    res.status(400);
    throw new Error('This order can no longer be confirmed. Please order again.');
  }
  const check = codCheck(order.totalPrice, order.shippingAddress?.postalCode);
  if (!check.ok) {
    res.status(400);
    throw new Error(check.reason);
  }
  const now = new Date();
  const confirmed = await Order.findOneAndUpdate(
    { _id: order._id, status: PENDING_PAYMENT, expiresAt: { $gt: now } },
    {
      $set: {
        status: PROCESSING,
        codFee: COD_FEE,
        totalPrice: round2(order.totalPrice + COD_FEE),
        'payment.method': 'COD',
        'payment.status': 'PENDING',
      },
      $push: { statusHistory: { status: PROCESSING, at: now, note: 'Order confirmed. Pay on delivery.' } },
    },
    { returnDocument: 'after' }
  );
  if (!confirmed) {
    res.status(409);
    throw new Error('Order was already paid, cancelled or expired. Please refresh.');
  }
  notify(req.user.email, req.user.name, confirmed, 'Order confirmed – pay on delivery');
  res.json(confirmed);
};

// A customer can cancel until the order has been packed.
const CANCELLABLE = [PENDING_PAYMENT, PAYMENT_FAILED, PAID, PROCESSING];

// POST /api/orders/:id/cancel: cancels, puts the stock back and returns any Nest Coins used.
const cancelOrder = async (req, res) => {
  const order = await loadOrder(req, res);
  assertOwnerOrAdmin(order, req.user, res);

  if (!CANCELLABLE.includes(order.status)) {
    res.status(400);
    throw new Error(`Order cannot be cancelled when it is ${order.status}`);
  }

  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';
  const cancelled = await cancelAndRestock(order._id, CANCELLABLE, {
    reason,
    note: req.user.isAdmin && !order.user.equals(req.user._id) ? 'Cancelled by the store' : '',
  });
  if (!cancelled) {
    res.status(409);
    throw new Error('Order status changed, please refresh');
  }
  res.json(cancelled);
};

// GET /api/orders/my: the signed-in customer's orders, newest first.
const getMyOrders = async (req, res) => {
  const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json(orders);
};

// GET /api/orders/:id
const getOrderById = async (req, res) => {
  const order = await loadOrder(req, res);
  assertOwnerOrAdmin(order, req.user, res);
  await order.populate('user', 'name email');
  res.json(order);
};

// GET /api/orders/:id/tracking: status, timeline and delivery window.
const getOrderTracking = async (req, res) => {
  const order = await findOrderByRef(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Order not found');
  }
  const { _id, orderNo, status, statusHistory, createdAt, updatedAt, delivery, payment } = order.toObject();
  res.json({ _id, orderNo, status, statusHistory, createdAt, updatedAt, delivery, payment: { razorpayMode: payment?.razorpayMode } });
};

// Last 10 digits of a phone number, so +91 and spaces do not matter when matching.
const digitsOf = (value) => String(value || '').replace(/\D/g, '').slice(-10);

// POST /api/orders/track: guest tracking. Needs the order number AND the email or phone used at checkout, and answers the same 404 for any mismatch so order numbers cannot be guessed.
const trackOrder = async (req, res) => {
  const orderNo = String(req.body?.orderNo || '').trim().toUpperCase();
  const contact = String(req.body?.contact || '').trim().toLowerCase();
  if (!orderNo || !contact) {
    res.status(400);
    throw new Error('Enter your order number and the phone number or email used at checkout');
  }
  const order = await Order.findOne({ orderNo }).populate('user', 'email phone').lean();
  const phone = digitsOf(contact);
  const matches = order && (
    (contact.includes('@') && String(order.user?.email || '').toLowerCase() === contact) ||
    (!contact.includes('@') && phone.length === 10 &&
      [order.shippingAddress?.phone, order.user?.phone].some((value) => digitsOf(value) === phone))
  );
  if (!matches) {
    res.status(404);
    throw new Error('We could not find an order matching those details');
  }
  res.json({
    orderNo: order.orderNo,
    status: order.status,
    statusHistory: order.statusHistory,
    createdAt: order.createdAt,
    delivery: order.delivery,
    cancelReason: order.cancelReason || '',
    items: order.items.map(({ name, image, price, qty, variantName }) => ({ name, image, price, qty, variantName })),
    itemsPrice: order.itemsPrice,
    discountPrice: order.discountPrice,
    shippingPrice: order.shippingPrice,
    codFee: order.codFee || 0,
    totalPrice: order.totalPrice,
    couponCode: order.couponCode,
    payment: { method: order.payment?.method, status: order.payment?.status, razorpayMode: order.payment?.razorpayMode },
    shippingAddress: {
      fullName: order.shippingAddress?.fullName,
      city: order.shippingAddress?.city,
      state: order.shippingAddress?.state,
      postalCode: order.shippingAddress?.postalCode,
    },
  });
};

// GET /api/orders (admin): filtered, paged list for the Orders screen.
const getAllOrders = async (req, res) => {
  const { page, limit } = parsePagination(req.query, 20, 100);
  const filter = await buildOrderFilter(req.query);
  const [orders, total] = await Promise.all([
    Order.find(filter).populate('user', 'name email').sort({ createdAt: -1 })
      .skip((page - 1) * limit).limit(limit).lean(),
    Order.countDocuments(filter),
  ]);
  res.json({ orders, page, pages: Math.max(1, Math.ceil(total / limit)), total });
};

/**
 * PUT /api/orders/:id/status (admin)
 * Moves the order one step along ALLOWED_NEXT using a compare-and-set on the current status, so two admins cannot apply conflicting changes. On DELIVERED: COD is marked paid, Nest Coins are credited once, and the referral bonus is considered.
 */
const updateOrderStatus = async (req, res) => {
  const { status } = req.body || {};
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : '';
  const order = await loadOrder(req, res);
  if (order.payment?.razorpayMode === 'test') throw httpError(409, 'Test orders cannot be fulfilled. Cancel the test order to release stock.');
  if (!(ALLOWED_NEXT[order.status] || []).includes(status)) {
    res.status(400);
    throw new Error(`Cannot change status from ${order.status} to ${status}`);
  }

  const now = new Date();
  const set = { status };
  if (status === DELIVERED && order.payment?.method === 'COD') {
    set['payment.status'] = 'PAID';
    set['payment.paidAt'] = now;
  }
  const earned = status === DELIVERED && !order.coinsAwarded ? earnFor(order) : 0;
  if (status === DELIVERED) {
    set.coinsAwarded = true;
    set.coinsEarned = earned;
  }
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    { $set: set, $push: { statusHistory: { status, at: now, note: note || STATUS_NOTES[status] || '' } } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    res.status(409);
    throw new Error('Order was changed by someone else, please refresh');
  }
  if (earned > 0) {
    creditCoins(updated.user, earned, 'EARN', updated, 'Earned on a delivered order').catch((error) => console.error('Coin credit failed:', error.message));
  }
  if (status === DELIVERED) {
    // Pays the referral bonus if this is a referred customer's first delivered order.
    // Best effort: a failure here must never undo or block the delivery itself.
    rewardReferral(updated.user, updated).catch((error) => console.error('Referral reward failed:', error.message));
  }
  if ([SHIPPED, OUT_FOR_DELIVERY, DELIVERED].includes(status)) {
    const heading = {
      [SHIPPED]: 'Your order has shipped',
      [OUT_FOR_DELIVERY]: 'Your order is out for delivery',
      [DELIVERED]: 'Your order was delivered',
    }[status];
    User.findById(updated.user, 'name email').lean()
      .then((customer) => notify(customer?.email, customer?.name || 'there', updated, heading))
      .catch(() => {});
  }
  res.json(updated);
};

// When the order was delivered, read from its status history.
const deliveredAtOf = (order) => {
  const entry = [...(order.statusHistory || [])].reverse().find((item) => item.status === DELIVERED);
  return new Date(entry?.at || order.updatedAt || order.createdAt);
};

// POST /api/orders/:id/return: the owner asks for a return within RETURN_DAYS of delivery, with a reason from a fixed list.
const requestReturn = async (req, res) => {
  const order = await loadOrder(req, res);
  if (!order.user.equals(req.user._id)) {
    res.status(403);
    throw new Error('You can only return your own orders');
  }
  if (order.status !== DELIVERED) throw httpError(400, 'Only delivered orders can be returned');
  if (order.returnRequest?.status) throw httpError(409, 'A return was already requested for this order');
  if (Date.now() > deliveredAtOf(order).getTime() + RETURN_DAYS * 86400000) {
    throw httpError(400, `The ${RETURN_DAYS}-day return window for this order has closed`);
  }
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (!RETURN_REASONS.includes(reason)) throw httpError(400, 'Please choose a reason for the return');
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: DELIVERED, 'returnRequest.status': { $exists: false } },
    { $set: { returnRequest: { status: RETURN_STATUS.REQUESTED, reason, note, requestedAt: new Date() } } },
    { returnDocument: 'after' }
  );
  if (!updated) throw httpError(409, 'A return was already requested for this order');
  res.status(201).json(updated);
};

// What an admin may do with a return request.
const RETURN_DECISIONS = {
  APPROVE: { from: RETURN_STATUS.REQUESTED, to: RETURN_STATUS.APPROVED },
  REJECT: { from: RETURN_STATUS.REQUESTED, to: RETURN_STATUS.REJECTED },
};

// PUT /api/orders/:id/return (admin): approve, reject (a note is required) or refund. Refunding restores stock and adjusts Nest Coins.
const decideReturn = async (req, res) => {
  const order = await loadOrder(req, res);
  const decision = String(req.body?.decision || '').toUpperCase();
  const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote.trim().slice(0, 300) : '';
  const current = order.returnRequest?.status;
  if (!current) throw httpError(400, 'This order has no return request');

  if (decision === 'REFUND') {
    if (current !== RETURN_STATUS.APPROVED) throw httpError(400, 'Approve the return before refunding it');
    const refunded = await refundReturn(order._id, adminNote);
    if (!refunded) throw httpError(409, 'The return was changed by someone else, please refresh');
    return res.json(refunded);
  }

  const rule = RETURN_DECISIONS[decision];
  if (!rule) throw httpError(400, 'Decision must be APPROVE, REJECT or REFUND');
  if (current !== rule.from) throw httpError(400, `A ${current.toLowerCase()} return cannot be ${rule.to.toLowerCase()}`);
  if (decision === 'REJECT' && !adminNote) throw httpError(400, 'Please add a note explaining why the return was rejected');
  const set = { 'returnRequest.status': rule.to, 'returnRequest.decidedAt': new Date() };
  if (adminNote) set['returnRequest.adminNote'] = adminNote;
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, 'returnRequest.status': rule.from },
    { $set: set },
    { returnDocument: 'after' }
  );
  if (!updated) throw httpError(409, 'The return was changed by someone else, please refresh');
  res.json(updated);
};

module.exports = {
  requestReturn, decideReturn,
  placeOrder, quoteOrder, payOrder, confirmCod, createRazorpayOrder, verifyRazorpayPayment, cancelOrder, getMyOrders,
  getOrderById, getOrderTracking, trackOrder, getAllOrders, updateOrderStatus, ALLOWED_NEXT, CANCELLABLE,
};
