/**
 * Admin controller: dashboard numbers, inventory, customers, support inbox,
 * newsletter list and CSV exports. Everything here sits behind protect + admin.
 *
 * Revenue rules used by the dashboard: only orders in REVENUE_STATUSES count, and
 * refunded orders are left out, so the sales figures never include returned money.
 */
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const Message = require('../models/Message');
const Subscriber = require('../models/Subscriber');
const { ORDER_STATUS, REVENUE_STATUSES } = require('../utils/constants');
const { parsePagination, escapeRegex } = require('../utils/helpers');
const { buildOrderFilter, ordersToCsv, csvCell } = require('../services/orderService');
const { httpError } = require('../utils/validation');

// Accepts only YYYY-MM-DD and returns a UTC Date, or null for anything else.
const parseDate = (value, endOfDay = false) => {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Turn ?period=7d|30d|90d or ?start&end into a safe date range; ends the request with 400 when the range is invalid or too long.
const validateRange = (req, res) => {
  const { start, end, period = '30d' } = req.query;
  let startDate;
  let endDate = new Date();

  if (start || end) {
    if (!start || !end) {
      res.status(400);
      throw new Error('Both start and end dates are required');
    }
    startDate = parseDate(start);
    endDate = parseDate(end, true);
    if (!startDate || !endDate) {
      res.status(400);
      throw new Error('Dates must use YYYY-MM-DD format');
    }
  } else {
    startDate = new Date(endDate);
    if (period === 'daily') {
      startDate.setUTCHours(0, 0, 0, 0);
    } else if (period === 'monthly') {
      startDate = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), 1));
    } else {
      const days = period === '7d' || period === 'weekly' ? 7 : 30;
      startDate.setUTCDate(startDate.getUTCDate() - days + 1);
      startDate.setUTCHours(0, 0, 0, 0);
    }
  }
  if (startDate > endDate) {
    res.status(400);
    throw new Error('Start date cannot be after end date');
  }
  return { startDate, endDate };
};

// The Mongo filter that selects orders counted as revenue inside a date range.
const revenueFilter = (startDate, endDate) => ({
  status: { $in: [...REVENUE_STATUSES] },
  'payment.status': { $ne: 'REFUNDED' },
  'payment.razorpayMode': { $ne: 'test' },
  createdAt: { $gte: startDate, $lte: endDate },
});

// India Standard Time is UTC+5:30. Today's figures are cut at IST midnight, as the shop owner expects.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

// Midnight (IST) at the start of today, as a UTC Date.
const startOfIstDay = () => new Date(Math.floor((Date.now() + IST_OFFSET_MS) / 86400000) * 86400000 - IST_OFFSET_MS);

// Numbers for the top of the dashboard: today's sales, orders to fulfil, cash on delivery still to collect, payment mix, low stock, unread messages, subscribers and returns waiting for a decision. Runs the queries in parallel.
const getOverview = async () => {
  const revenue = { status: { $in: [...REVENUE_STATUSES] }, 'payment.status': { $ne: 'REFUNDED' }, 'payment.razorpayMode': { $ne: 'test' } };
  const [today, toFulfil, codPending, paymentMix, lowStock, unreadMessages, subscribers, returnsPending] = await Promise.all([
    Order.aggregate([
      { $match: { ...revenue, createdAt: { $gte: startOfIstDay() } } },
      { $group: { _id: null, sales: { $sum: '$totalPrice' }, orders: { $sum: 1 } } },
    ]),
    Order.countDocuments({ status: { $in: [ORDER_STATUS.PAID, ORDER_STATUS.PROCESSING, ORDER_STATUS.PACKED] }, 'payment.razorpayMode': { $ne: 'test' } }),
    Order.aggregate([
      { $match: { 'payment.method': 'COD', status: { $in: [ORDER_STATUS.PROCESSING, ORDER_STATUS.PACKED, ORDER_STATUS.SHIPPED, ORDER_STATUS.OUT_FOR_DELIVERY] } } },
      { $group: { _id: null, amount: { $sum: '$totalPrice' }, orders: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: revenue },
      { $group: { _id: { $ifNull: ['$payment.method', 'UNKNOWN'] }, orders: { $sum: 1 }, value: { $sum: '$totalPrice' } } },
      { $sort: { value: -1 } },
    ]),
    Product.find({ stock: { $gt: 0, $lte: 5 } }).select('name image stock category').sort({ stock: 1 }).limit(6).lean(),
    Message.countDocuments({ read: false }),
    Subscriber.countDocuments(),
    Order.countDocuments({ 'returnRequest.status': { $in: ['REQUESTED', 'APPROVED'] } }),
  ]);
  return {
    today: { sales: today[0]?.sales || 0, orders: today[0]?.orders || 0 },
    toFulfil,
    codPending: { amount: codPending[0]?.amount || 0, orders: codPending[0]?.orders || 0 },
    paymentMix: paymentMix.map((row) => ({ method: row._id, orders: row.orders, value: row.value })),
    lowStock,
    unreadMessages,
    subscribers,
    returnsPending,
  };
};

// GET /api/admin/analytics: totals, a sales trend by day, best-selling products and revenue by category for the chosen range.
const getAnalytics = async (req, res) => {
  const { startDate, endDate } = validateRange(req, res);
  const filter = revenueFilter(startDate, endDate);

  const [summary, trend, topProducts, categories] = await Promise.all([
    Order.aggregate([
      { $match: filter },
      { $group: { _id: null, sales: { $sum: '$totalPrice' }, orders: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: filter },
      { $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
        sales: { $sum: '$totalPrice' },
        orders: { $sum: 1 },
      } },
      { $sort: { _id: 1 } },
    ]),
    Order.aggregate([
      { $match: filter },
      { $unwind: '$items' },
      { $group: { _id: '$items.product', name: { $first: '$items.name' }, quantity: { $sum: '$items.qty' }, revenue: { $sum: { $multiply: ['$items.price', '$items.qty'] } } } },
      { $sort: { quantity: -1 } },
      { $limit: 8 },
    ]),
    Order.aggregate([
      { $match: filter },
      { $unwind: '$items' },
      { $lookup: { from: 'products', localField: 'items.product', foreignField: '_id', as: 'product' } },
      { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
      { $group: { _id: { $ifNull: ['$product.category', 'Unknown'] }, revenue: { $sum: { $multiply: ['$items.price', '$items.qty'] } }, quantity: { $sum: '$items.qty' } } },
      { $sort: { revenue: -1 } },
    ]),
  ]);

  const revenueSummary = summary[0] || { sales: 0, orders: 0 };
  const customerCount = await User.countDocuments({ isAdmin: { $ne: true } });
  const overview = await getOverview();

  res.json({
    metrics: {
      totalSales: revenueSummary.sales,
      totalOrders: revenueSummary.orders,
      averageOrderValue: revenueSummary.orders ? revenueSummary.sales / revenueSummary.orders : 0,
      totalCustomers: customerCount,
    },
    trend,
    topProducts,
    categories,
    overview,
  });
};

// GET /api/admin/inventory: every product with its stock; low-stock and out-of-stock counts use ?threshold (default 5).
const getInventory = async (req, res) => {
  const threshold = Math.max(0, Number(req.query.threshold ?? 5));
  if (!Number.isInteger(threshold)) {
    res.status(400);
    throw new Error('Low-stock threshold must be a whole number');
  }
  const [products, lowStockCount, outOfStockCount] = await Promise.all([
    Product.find().select('name brand category price stock variants updatedAt').sort({ stock: 1, name: 1 }).lean(),
    Product.countDocuments({ $or: [{ stock: { $gt: 0, $lte: threshold } }, { 'variants.stock': { $gt: 0, $lte: threshold } }] }),
    Product.countDocuments({ stock: { $lte: 0 } }),
  ]);
  res.json({
    threshold,
    lowStockCount,
    outOfStockCount,
    products: products.map((product) => ({
      ...product,
      lowStock: product.stock > 0 && product.stock <= threshold,
      outOfStock: product.stock <= 0,
      variants: (product.variants || []).map((variant) => ({
        ...variant,
        lowStock: variant.stock > 0 && variant.stock <= threshold,
        outOfStock: variant.stock <= 0,
      })),
    })),
  });
};

// PUT /api/admin/inventory/:id: set the stock of a product, or of one variant when variantSku is sent. The product total is recalculated.
const updateStock = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(400);
    throw new Error('Invalid product ID');
  }
  const stock = validateStockValue(req.body?.stock);
  const variantSku = typeof req.body?.variantSku === 'string' ? req.body.variantSku.trim() : '';
  if (stock === null) {
    res.status(400);
    throw new Error('Stock must be a whole number of at least 0');
  }

  let product;
  if (variantSku) {
    product = await Product.findOneAndUpdate(
      { _id: id, 'variants.sku': variantSku },
      { $set: { 'variants.$.stock': stock } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!product) {
      res.status(404);
      throw new Error('Product variant not found');
    }
  } else {
    product = await Product.findOneAndUpdate(
      { _id: id },
      { $set: { stock } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!product) {
      res.status(404);
      throw new Error('Product not found');
    }
  }
  res.json({ message: 'Inventory updated', product });
};

// GET /api/admin/customers: paged customer list with optional search by name or email.
const getCustomers = async (req, res) => {
  const { page, limit } = parsePagination(req.query, 20, 100);
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const filter = { isAdmin: { $ne: true } };
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
    ];
  }

  const [users, total] = await Promise.all([
    User.find(filter).select('_id name email phone createdAt blocked').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  const ids = users.map((user) => user._id);
  const summaries = await Order.aggregate([
    { $match: { user: { $in: ids } } },
    { $group: { _id: '$user', orderCount: { $sum: 1 }, spent: { $sum: { $cond: [{ $and: [{ $in: ['$status', [...REVENUE_STATUSES]] }, { $ne: ['$payment.status', 'REFUNDED'] }, { $ne: [{ $ifNull: ['$payment.razorpayMode', ''] }, 'test'] }] }, '$totalPrice', 0] } }, lastOrderAt: { $max: '$createdAt' } } },
  ]);
  const summaryMap = new Map(summaries.map((summary) => [String(summary._id), summary]));
  const customers = users.map((user) => {
    const summary = summaryMap.get(String(user._id));
    return { ...user, orderCount: summary?.orderCount || 0, spent: summary?.spent || 0, lastOrderAt: summary?.lastOrderAt || null };
  });

  res.json({ customers, page, pages: Math.max(1, Math.ceil(total / limit)), total });
};

// A stock level must be a whole number of 0 or more.
const validateStockValue = (value) => {
  const stock = Number(value);
  return Number.isInteger(stock) && stock >= 0 ? stock : null;
};

// PUT /api/admin/customers/:id/block: suspend or restore a customer. Blocked users cannot sign in and their old tokens stop working.
const setCustomerBlocked = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(400, 'Invalid customer ID');
  if (typeof req.body?.blocked !== 'boolean') throw httpError(400, 'blocked must be true or false');
  const user = await User.findById(req.params.id);
  if (!user) throw httpError(404, 'Customer not found');
  if (user.isAdmin) throw httpError(400, 'Admin accounts cannot be blocked');
  user.blocked = req.body.blocked;
  if (user.blocked) user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  res.json({ _id: user._id, blocked: user.blocked });
};

// Columns of the product export. They match the import template, so an exported file can be edited and imported again.
const PRODUCT_CSV_HEADER = ['name', 'brand', 'category', 'price', 'mrp', 'stock', 'image', 'description', 'highlights', 'tags', 'howToUse', 'ingredients', 'variants'];

// GET /api/admin/products.csv: the whole catalogue as CSV.
const exportProducts = async (req, res) => {
  const { csvCell } = require('../utils/csv');
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="shopnest-products-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.write(`\uFEFF${PRODUCT_CSV_HEADER.join(',')}\r\n`);
  for await (const p of Product.find().sort({ createdAt: 1 }).lean().cursor()) {
    const row = [
      p.name, p.brand, p.category, p.price, p.mrp ?? p.price, p.stock, p.image, p.description,
      (p.highlights || []).join(' | '), (p.tags || []).join(' | '), p.howToUse || '', p.ingredients || '',
      p.variants && p.variants.length ? JSON.stringify(p.variants) : '',
    ];
    res.write(`${row.map(csvCell).join(',')}\r\n`);
  }
  res.end();
};

// GET /api/admin/orders.csv: orders matching the same filters as the orders screen (capped at 5,000 rows).
const exportOrders = async (req, res) => {
  const filter = await buildOrderFilter(req.query);
  const orders = await Order.find(filter).populate('user', 'name email').sort({ createdAt: -1 }).limit(5000).lean();
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="shopnest-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
  });
  res.send(ordersToCsv(orders));
};

// GET /api/admin/messages: contact-form messages, newest first (?status=unread to filter).
const listMessages = async (req, res) => {
  const { page, limit } = parsePagination(req.query, 20, 100);
  const filter = {};
  if (req.query.status === 'unread') filter.read = false;
  if (req.query.status === 'read') filter.read = true;
  const [messages, total, unread] = await Promise.all([
    Message.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Message.countDocuments(filter),
    Message.countDocuments({ read: false }),
  ]);
  res.json({ messages, unread, page, pages: Math.max(1, Math.ceil(total / limit)), total });
};

// PUT /api/admin/messages/:id: mark a message read or unread.
const updateMessage = async (req, res) => {
  if (typeof req.body?.read !== 'boolean') throw httpError(400, 'read must be true or false');
  const message = await Message.findByIdAndUpdate(req.params.id, { read: req.body.read }, { returnDocument: 'after' });
  if (!message) throw httpError(404, 'Message not found');
  res.json(message);
};

// DELETE /api/admin/messages/:id
const removeMessage = async (req, res) => {
  const message = await Message.findByIdAndDelete(req.params.id);
  if (!message) throw httpError(404, 'Message not found');
  res.json({ message: 'Message deleted' });
};

// GET /api/admin/subscribers: newsletter sign-ups with optional search.
const listSubscribers = async (req, res) => {
  const { page, limit } = parsePagination(req.query, 25, 100);
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  const filter = search ? { email: { $regex: escapeRegex(search), $options: 'i' } } : {};
  const [subscribers, total] = await Promise.all([
    Subscriber.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Subscriber.countDocuments(filter),
  ]);
  res.json({ subscribers, page, pages: Math.max(1, Math.ceil(total / limit)), total });
};

// GET /api/admin/subscribers.csv
const exportSubscribers = async (req, res) => {
  const subscribers = await Subscriber.find().sort({ createdAt: -1 }).limit(20000).lean();
  const rows = [['Email', 'Source', 'Subscribed at'], ...subscribers.map((s) => [s.email, s.source, new Date(s.createdAt).toISOString()])];
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="shopnest-subscribers.csv"',
  });
  res.send(`\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`);
};

module.exports = {
  getAnalytics, getInventory, updateStock, getCustomers, validateRange, validateStockValue, revenueFilter,
  setCustomerBlocked, exportOrders, exportProducts, listMessages, updateMessage, removeMessage, listSubscribers, exportSubscribers,
};
