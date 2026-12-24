/**
 * Background job: cancel unpaid orders whose payment window has passed and put the
 * reserved stock back on the shelf. It runs every minute inside the API process,
 * so no separate worker is needed.
 */
const Order = require('../models/Order');
const { cancelAndRestock } = require('../services/orderService');
const { ORDER_STATUS } = require('../utils/constants');

// Cancel up to 100 expired PENDING_PAYMENT orders per run. cancelAndRestock is safe to run twice, so overlapping runs cannot double-release stock.
const releaseExpiredOrders = async () => {
  const expired = await Order.find({
    status: ORDER_STATUS.PENDING_PAYMENT,
    expiresAt: { $lt: new Date() },
  }).select('_id').limit(100).lean();

  for (const order of expired) {
    const cancelled = await cancelAndRestock(order._id, [ORDER_STATUS.PENDING_PAYMENT], {
      reason: 'Payment window expired',
      note: 'Cancelled because the payment window expired',
    });
    if (cancelled) console.log(`Expired order ${order._id} cancelled, stock released`);
  }
};

// Start the once-a-minute timer. Errors are logged and never stop the timer.
const startExpiredOrderJob = () => {
  setInterval(() => {
    releaseExpiredOrders().catch((err) => console.error('Expired-order job failed:', err.message));
  }, 60 * 1000);
};

module.exports = { releaseExpiredOrders, startExpiredOrderJob };
