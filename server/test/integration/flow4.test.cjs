const path = require('path');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const serverDir = (process.argv[2] || path.join(__dirname, '..', '..'));
const req = (m) => require(path.join(serverDir, m));
const results = [];
const check = (name, cond, extra = '') => {
  results.push([cond ? 'PASS' : 'FAIL', name, extra]);
  if (!cond) process.exitCode = 1;
};
const origLog = console.log;
console.log = (...args) => {
  const line = args.join(' ');
  if (/^(GET|POST|PUT|DELETE) /.test(line) || line.startsWith('[email:dev]') || line.includes('\u001b[')) return;
  origLog(...args);
};

(async () => {
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.MONGO_URI = repl.getUri('shop4');
  process.env.JWT_SECRET = 'integration-secret-with-enough-length-123456';
  process.env.NODE_ENV = 'test';
  const mongoose = req('node_modules/mongoose');
  await mongoose.connect(process.env.MONGO_URI);
  const request = req('node_modules/supertest');
  const { app } = req('server.js');
  const Product = req('models/Product');
  const User = req('models/User');
  const Order = req('models/Order');
  await Promise.all(['Product', 'User', 'Order', 'Cart'].map((n) => req(`models/${n}`).syncIndexes()));

  const [serum] = await Product.create([
    { name: 'Glow Serum', brand: 'Aura', description: 'Serum', price: 1000, mrp: 1200, image: '/x.svg', category: 'Skincare', stock: 20 },
  ]);
  await User.create([
    { name: 'Boss', email: 'boss@shop.com', password: 'admin12345', isAdmin: true, emailVerified: true },
    { name: 'Asha Buyer', email: 'asha@example.com', password: 'Secure123', phone: '9876500001', emailVerified: true },
  ]);
  const login = async (email, password) => (await request(app).post('/api/auth/login').send({ email, password })).body;
  const admin = (await login('boss@shop.com', 'admin12345')).token;
  const asha = (await login('asha@example.com', 'Secure123')).token;
  const as = (token) => ({
    get: (u) => request(app).get(u).set('Authorization', `Bearer ${token}`),
    post: (u, b) => request(app).post(u).set('Authorization', `Bearer ${token}`).send(b || {}),
    put: (u, b) => request(app).put(u).set('Authorization', `Bearer ${token}`).send(b || {}),
    del: (u, b) => request(app).delete(u).set('Authorization', `Bearer ${token}`).send(b || {}),
  });
  const A = as(asha), ADM = as(admin);
  const address = () => ({ fullName: 'Asha Buyer', phone: '9876500001', address: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001', country: 'India' });
  const item = (n, extra = {}) => ({ name: `Bulk Product ${n}`, brand: 'Aurelle', category: 'Makeup', price: 100 + n, mrp: 150 + n, stock: 10, image: '/shopnest-products/beauty/x.svg', description: 'A fictional product for tests.', highlights: 'One | Two', tags: 'New | Bogus', ...extra });

  let r = await request(app).post('/api/products/bulk').send({ products: [item(1)] });
  check('bulk import needs a login', r.status === 401);
  r = await A.post('/api/products/bulk', { products: [item(1)] });
  check('bulk import is admin only', r.status === 403);
  r = await ADM.post('/api/products/bulk', { products: [] });
  check('an empty list is refused', r.status === 400);
  r = await ADM.post('/api/products/bulk', { products: Array.from({ length: 501 }, (_, i) => item(i)) });
  check('more than 500 products per request is refused', r.status === 400 && /at most 500/.test(r.body.message), r.body.message);

  const mixed = [
    item(1),
    item(2, { variants: [{ sku: 'A-1', name: 'Red', color: '#c00', stock: 5 }, { sku: 'A-2', name: 'Blue', color: '#00c', stock: 7 }] }),
    item(3, { category: 'Gadgets' }),
    item(4, { price: 'abc' }),
    item(5, { image: 'javascript:alert(1)' }),
    item(6, { name: '' }),
    item(1),
    { ...item(7), name: 'Glow Serum' },
    item(8, { variants: [{ sku: 'D', stock: 1 }, { sku: 'D', stock: 2 }] }),
    item(9, { stock: -4 }),
  ];
  r = await ADM.post('/api/products/bulk', { products: mixed });
  check('valid rows are created and bad rows are reported', r.status === 201 && r.body.created === 2 && r.body.errors.length === 6, JSON.stringify([r.body.created, r.body.errors.map((e) => e.row)]));
  check('duplicates (in the file or the store) are skipped', r.body.skipped.length === 2 && r.body.skipped.map((s) => s.row).sort().join() === '7,8', JSON.stringify(r.body.skipped));
  check('each problem names its row', r.body.errors.every((e) => e.row >= 3 && e.message));
  const one = await Product.findOne({ name: 'Bulk Product 1' }).lean();
  check('lists are split on pipes and unknown badges dropped', one.highlights.join() === 'One,Two' && one.tags.join() === 'New' && one.rating === 0);
  const two = await Product.findOne({ name: 'Bulk Product 2' }).lean();
  check('variants are kept and stock is their total', two.variants.length === 2 && two.stock === 12, String(two.stock));
  r = await ADM.post('/api/products/bulk', { products: [item(1), item(10)] });
  check('importing again skips what exists', r.body.created === 1 && r.body.skipped.length === 1);

  const big = Array.from({ length: 300 }, (_, i) => item(1000 + i, { description: 'A longer description. '.repeat(40) }));
  r = await ADM.post('/api/products/bulk', { products: big });
  check('a large import (over 100 kB) goes through', r.status === 201 && r.body.created === 300, r.body.message || String(r.body.created));

  const ids = (await Product.find({ name: /^Bulk Product (1|2|10)$/ }).select('_id').lean()).map((p) => String(p._id));
  r = await A.put('/api/products/bulk', { ids, priceChangePercent: 10 });
  check('bulk update is admin only', r.status === 403);
  r = await ADM.put('/api/products/bulk', { ids: ['nope'], priceChangePercent: 10 });
  check('bad ids are refused', r.status === 400);
  r = await ADM.put('/api/products/bulk', { ids });
  check('a change must be chosen', r.status === 400);
  r = await ADM.put('/api/products/bulk', { ids, priceChangePercent: 5000 });
  check('absurd price changes are refused', r.status === 400);
  const before = await Product.findOne({ name: 'Bulk Product 1' }).lean();
  r = await ADM.put('/api/products/bulk', { ids, priceChangePercent: 10 });
  const after = await Product.findOne({ name: 'Bulk Product 1' }).lean();
  check('prices and MRPs move by the percentage', r.status === 200 && r.body.modified === 3 && after.price === Math.round(before.price * 1.1) && after.mrp === Math.round(before.mrp * 1.1), JSON.stringify([before.price, after.price, before.mrp, after.mrp]));
  r = await ADM.put('/api/products/bulk', { ids, stock: 40 });
  const withVariants = await Product.findOne({ name: 'Bulk Product 2' }).lean();
  const plain = await Product.findOne({ name: 'Bulk Product 1' }).lean();
  check('stock is set on products and on every variant', plain.stock === 40 && withVariants.variants.every((v) => v.stock === 40) && withVariants.stock === 80, JSON.stringify([plain.stock, withVariants.stock]));
  r = await ADM.put('/api/products/bulk', { ids, stock: -1 });
  check('negative stock is refused', r.status === 400);

  r = await ADM.get('/api/admin/products.csv');
  const lines = r.text.split(/\r?\n/);
  check('product export is a CSV with the import columns', r.status === 200 && /text\/csv/.test(r.headers['content-type']) && lines[0].replace(/^﻿/, '') === 'name,brand,category,price,mrp,stock,image,description,highlights,tags,howToUse,ingredients,variants' && lines.length > 300, String(lines.length));
  r = await A.get('/api/admin/products.csv');
  check('product export is admin only', r.status === 403);

  const { csvToObjects } = req('utils/csv');
  const parsed = csvToObjects(r.status === 403 ? (await ADM.get('/api/admin/products.csv')).text : '');
  const roundTrip = parsed.find((p) => p.name === 'Bulk Product 2');
  check('exported rows can be imported again', roundTrip && JSON.parse(roundTrip.variants).length === 2 && roundTrip.highlights === 'One | Two');

  r = await A.del('/api/products/bulk', { ids });
  check('bulk delete is admin only', r.status === 403);
  r = await ADM.del('/api/products/bulk', { ids });
  const left = await Product.countDocuments({ _id: { $in: ids } });
  check('bulk delete removes the chosen products', r.status === 200 && r.body.deleted === 3 && left === 0);

  r = await request(app).get('/api/config');
  check('config lists the gift wrap fee', r.status === 200 && r.body.giftWrapFee === 49, String(r.body.giftWrapFee));
  const fillCart = async (T, product, qty) => { await T.del('/api/cart'); return T.post('/api/cart', { productId: String(product._id), qty }); };
  await fillCart(A, serum, 1);
  r = await A.post('/api/orders/quote', { pincode: '560001' });
  const plainTotal = r.body.total;
  r = await A.post('/api/orders/quote', { pincode: '560001', giftWrap: true });
  check('quote adds the gift wrap fee', r.body.giftFee === 49 && r.body.total === plainTotal + 49, JSON.stringify([plainTotal, r.body.total, r.body.giftFee]));
  r = await A.post('/api/orders/quote', { pincode: '560001', giftWrap: false });
  check('no gift wrap, no fee', r.body.giftFee === 0 && r.body.total === plainTotal);
  r = await A.post('/api/orders', { shippingAddress: address(), giftWrap: true, giftMessage: '  Happy birthday!  ' });
  const gift = r.body;
  check('an order can be gift wrapped with a message', r.status === 201 && gift.giftWrap === true && gift.giftFee === 49 && gift.giftMessage === 'Happy birthday!' && gift.totalPrice === plainTotal + 49, JSON.stringify([gift.giftFee, gift.giftMessage, gift.totalPrice]));
  r = await A.post(`/api/orders/${gift._id}/cod`);
  check('COD adds its fee on top of the gift wrap', r.status === 200 && r.body.totalPrice === plainTotal + 49 + r.body.codFee, JSON.stringify([r.body.totalPrice, r.body.codFee]));
  await fillCart(A, serum, 1);
  r = await A.post('/api/orders', { shippingAddress: address(), giftMessage: 'Should be ignored' });
  check('a message without gift wrap is ignored', r.status === 201 && r.body.giftWrap === false && r.body.giftFee === 0 && r.body.giftMessage === '');
  await fillCart(A, serum, 1);
  r = await A.post('/api/orders', { shippingAddress: address(), giftWrap: true, giftMessage: 'x'.repeat(500) });
  check('long gift messages are trimmed', r.status === 201 && r.body.giftMessage.length === 200);
  const csv = await ADM.get('/api/admin/orders.csv');
  check('the order CSV carries the gift wrap note', /Gift wrap/.test(csv.text) && /Happy birthday!/.test(csv.text));
  const fresh = await Order.findById(gift._id).lean();
  check('the gift fields are stored on the order', fresh.giftWrap === true && fresh.giftFee === 49);

  for (const [s, n, x] of results) origLog(`${s}  ${n}${x && s === 'FAIL' ? '  — ' + x : ''}`);
  const bad = results.filter(([s]) => s === 'FAIL').length;
  origLog(`\n${results.length - bad}/${results.length} passed`);
  await mongoose.disconnect();
  await repl.stop();
  process.exit(bad ? 1 : 0);
})().catch((e) => { origLog('CRASH', e); process.exit(2); });
