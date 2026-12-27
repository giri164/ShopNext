/**
 * Order: a snapshot of what was bought, where it goes, what was paid and its
 * whole history. Names, prices and images are copied from the products at purchase
 * time, so later catalogue edits never change an old order.
 */
const mongoose = require('mongoose');
const { ORDER_STATUS, PAYMENT_METHODS, PAYMENT_STATUS, RETURN_STATUS } = require('../utils/constants');

// One purchased line (a copy of the product details at the time of purchase).
const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    image: { type: String, required: true },
    price: { type: Number, required: true },
    mrp: { type: Number, default: 0 },
    qty: { type: Number, required: true, min: 1 },
    variantSku: { type: String, trim: true, default: '' },
    variantName: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

// One entry of the order timeline shown to customers and admins.
const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: Object.values(ORDER_STATUS), required: true },
    at: { type: Date, required: true },
    note: { type: String, trim: true, default: '', maxlength: 200 },
  },
  { _id: false }
);

// The order itself.
const orderSchema = new mongoose.Schema(
  {
    // Customer-facing number such as SN48213907.
    orderNo: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    items: { type: [orderItemSchema], required: true },
    shippingAddress: {
      fullName: { type: String, default: '' },
      phone: { type: String, default: '' },
      address: { type: String, required: true },
      landmark: { type: String, default: '' },
      state: { type: String, default: '' },
      city: { type: String, required: true },
      postalCode: { type: String, required: true },
      country: { type: String, required: true },
    },
    // Sum of the lines before delivery, fees and discounts.
    itemsPrice: { type: Number, required: true },
    shippingPrice: { type: Number, required: true },
    // Cash on Delivery handling fee (0 for online payments).
    codFee: { type: Number, default: 0, min: 0 },
    totalPrice: { type: Number, required: true },
    // Chosen delivery method and the promised date window.
    delivery: {
      method: { type: String, enum: ['STANDARD', 'EXPRESS'], default: 'STANDARD' },
      from: Date,
      to: Date,
    },
    status: {
      type: String,
      enum: Object.values(ORDER_STATUS),
      default: ORDER_STATUS.PENDING_PAYMENT,
    },
    // Append-only timeline.
    statusHistory: { type: [statusHistorySchema], default: [] },
    // How and whether the order was paid. `upi` holds the sandbox request state.
    payment: {
      method: { type: String, enum: PAYMENT_METHODS },
      status: { type: String, enum: PAYMENT_STATUS, default: 'PENDING' },
      transactionId: String,
      paidAt: Date,
      razorpayOrderId: String,
      razorpayOrderMode: { type: String, enum: ['test', 'live'] },
      razorpayMode: { type: String, enum: ['test', 'live'] },
      upi: {
        vpa: String,
        app: String,
        status: { type: String, enum: ['AWAITING_APPROVAL', 'SUCCESS', 'FAILED', 'EXPIRED'] },
        requestedAt: Date,
        expiresAt: Date,
        failureReason: String,
      },
    },
    // Payment deadline; the expired-order job cancels unpaid orders after it.
    expiresAt: { type: Date, required: true },
    // Coupon discount applied.
    discountPrice: { type: Number, default: 0, min: 0 },
    couponCode: { type: String, default: '', trim: true, uppercase: true },
    cancelReason: { type: String, trim: true, default: '', maxlength: 200 },
    // Gift wrap choice, fee and the message printed on the invoice.
    giftWrap: { type: Boolean, default: false },
    giftFee: { type: Number, default: 0, min: 0 },
    giftMessage: { type: String, trim: true, default: '', maxlength: 200 },
    // Nest Coins spent on this order and the rupee discount they gave.
    coinsUsed: { type: Number, default: 0, min: 0 },
    coinDiscount: { type: Number, default: 0, min: 0 },
    // Coins this order earns on delivery; coinsAwarded makes sure they are paid only once.
    coinsEarned: { type: Number, default: 0, min: 0 },
    coinsAwarded: { type: Boolean, default: false },
    // Return workflow state, from request to refund.
    returnRequest: {
      status: { type: String, enum: Object.values(RETURN_STATUS) },
      reason: { type: String, trim: true, maxlength: 80 },
      note: { type: String, trim: true, maxlength: 300 },
      requestedAt: Date,
      decidedAt: Date,
      adminNote: { type: String, trim: true, maxlength: 300 },
      refundAmount: Number,
      refundedAt: Date,
    },
  },
  { timestamps: true }
);

// Indexes for the common queries: my orders, admin filters, the expiry job, newest first and returns to review.
orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ status: 1, expiresAt: 1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ 'returnRequest.status': 1 }, { sparse: true });

module.exports = mongoose.model('Order', orderSchema);
