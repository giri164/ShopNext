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
  process.env.MONGO_URI = repl.getUri('shop3');
  process.env.JWT_SECRET = 'integration-secret-with-enough-length-123456';
  process.env.NODE_ENV = 'test';
  const mongoose = req('node_modules/mongoose');
  await mongoose.connect(process.env.MONGO_URI);
  const request = req('node_modules/supertest');
  const { app } = req('server.js');
  const Product = req('models/Product');
  const User = req('models/User');
  const Order = req('models/Order');
  const Coupon = req('models/Coupon');
  await Promise.all(['Product', 'User', 'Order', 'Cart', 'Coupon'].map((n) => req(`models/${n}`).syncIndexes()));

  const [serum, phone] = await Product.create([
    { name: 'Glow Serum', brand: 'Aura', description: 'Serum', price: 1000, mrp: 1200, image: 'x', category: 'Skincare', stock: 20 },
    { name: 'Nova X5', brand: 'Nova', description: 'Phone', price: 1899, mrp: 2199, image: 'x', category: 'Mobiles', stock: 5 },
  ]);
  await Coupon.create([{ code: 'WELCOME10', type: 'PERCENT', value: 10, minOrderValue: 500, maxDiscount: 200, usageLimit: 5, description: '10% off' }]);
  await User.create([
    { name: 'Boss', email: 'boss@shop.com', password: 'admin12345', isAdmin: true, emailVerified: true },
    { name: 'Asha Buyer', email: 'asha@example.com', password: 'Secure123', phone: '9876500001', emailVerified: true },
    { name: 'Ravi Other', email: 'ravi@example.com', password: 'Secure123', emailVerified: true },
  ]);
  const login = async (email, password) => (await request(app).post('/api/auth/login').send({ email, password })).body;
  const admin = (await login('boss@shop.com', 'admin12345')).token;
  const asha = (await login('asha@example.com', 'Secure123')).token;
  const ravi = (await login('ravi@example.com', 'Secure123')).token;
  const as = (token) => ({
    get: (u) => request(app).get(u).set('Authorization', `Bearer ${token}`),
    post: (u, b) => request(app).post(u).set('Authorization', `Bearer ${token}`).send(b || {}),
    put: (u, b) => request(app).put(u).set('Authorization', `Bearer ${token}`).send(b || {}),
    del: (u) => request(app).delete(u).set('Authorization', `Bearer ${token}`),
  });
  const A = as(asha), R = as(ravi), ADM = as(admin);
  const address = (pin = '560001') => ({ fullName: 'Asha Buyer', phone: '9876500001', address: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', postalCode: pin, country: 'India' });
  const fillCart = async (T, product, qty) => { await T.del('/api/cart'); return T.post('/api/cart', { productId: String(product._id), qty }); };
  const deliver = async (id) => { for (const status of ['PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']) await ADM.put(`/api/orders/${id}/status`, { status }); };
  const ashaDoc = () => User.findOne({ email: 'asha@example.com' }).lean();

  let r = await request(app).get('/api/config');
  check('config lists return reasons and the coin rules', r.status === 200 && r.body.returnReasons.includes('Damaged or defective') && r.body.coins.value === 1 && r.body.coins.maxRedeemPct === 0.2 && r.body.coins.earnRate > 0, JSON.stringify(r.body.coins));

  await fillCart(A, serum, 2);
  r = await A.post('/api/orders/quote', { pincode: '560001', useCoins: true });
  check('a new account has no coins to use', r.status === 200 && r.body.coins.balance === 0 && r.body.coins.usable === 0 && r.body.coinDiscount === 0, JSON.stringify(r.body.coins));
  check('quote shows the coins the order would earn', r.body.coins.earn === Math.floor(2000 * r.body.coins.rate), String(r.body.coins.earn));
  r = await A.get('/api/account/coins');
  check('coin wallet starts empty', r.status === 200 && r.body.coins === 0 && r.body.ledger.length === 0);

  await User.updateOne({ email: 'asha@example.com' }, { $set: { coins: 500 } });
  r = await A.post('/api/orders/quote', { pincode: '560001' });
  check('quote offers coins without applying them', r.body.coins.balance === 500 && r.body.coins.usable === 400 && r.body.coins.applied === 0 && r.body.total === 2000, JSON.stringify(r.body));
  const plainTotal = r.body.total;
  r = await A.post('/api/orders/quote', { pincode: '560001', useCoins: true });
  check('using coins takes up to 20% off', r.body.coins.applied === 400 && r.body.coinDiscount === 400 && r.body.total === plainTotal - 400, JSON.stringify(r.body));
  r = await A.post('/api/orders/quote', { pincode: '560001', useCoins: true, couponCode: 'WELCOME10' });
  check('the coin cap is worked out after the coupon', r.body.discount === 200 && r.body.coins.usable === Math.floor((2000 - 200) * 0.2) && r.body.total === 2000 - 200 - r.body.coinDiscount, JSON.stringify(r.body.coins));
  r = await A.post('/api/orders/quote', { pincode: '560001', useCoins: true, method: 'COD' });
  check('COD fee still applies on top of coins', r.body.codFee > 0 && r.body.total === 2000 - 400 + r.body.codFee, JSON.stringify([r.body.total, r.body.codFee]));

  r = await A.post('/api/orders', { shippingAddress: address(), useCoins: true });
  const coinOrder = r.body;
  check('placing an order with coins spends them', r.status === 201 && coinOrder.coinsUsed === 400 && coinOrder.coinDiscount === 400 && coinOrder.totalPrice === 1600, JSON.stringify([coinOrder.coinsUsed, coinOrder.totalPrice]));
  let me = await ashaDoc();
  check('the balance drops and the ledger records it', me.coins === 100 && me.coinLedger.at(-1).type === 'REDEEM' && me.coinLedger.at(-1).amount === -400 && me.coinLedger.at(-1).orderNo === coinOrder.orderNo, JSON.stringify(me.coinLedger.at(-1)));
  r = await A.post(`/api/orders/${coinOrder._id}/cancel`, { reason: 'Changed my mind' });
  me = await ashaDoc();
  check('cancelling gives the coins back', r.status === 200 && me.coins === 500 && me.coinLedger.at(-1).type === 'REFUND' && me.coinLedger.at(-1).amount === 400);
  r = await A.post(`/api/orders/${coinOrder._id}/cancel`, {});
  me = await ashaDoc();
  check('a second cancel cannot refund twice', r.status === 400 && me.coins === 500);

  await User.updateOne({ email: 'asha@example.com' }, { $set: { coins: 30 } });
  await fillCart(A, serum, 1);
  r = await A.post('/api/orders', { shippingAddress: address(), useCoins: true });
  check('coins are capped by the balance', r.status === 201 && r.body.coinsUsed === 30 && r.body.totalPrice === 970 + 0, JSON.stringify([r.body.coinsUsed, r.body.totalPrice]));
  await A.post(`/api/orders/${r.body._id}/cancel`, {});

  await User.updateOne({ email: 'asha@example.com' }, { $set: { coins: 0 } });
  await fillCart(A, serum, 1);
  r = await A.post('/api/orders', { shippingAddress: address(), useCoins: true });
  check('asking for coins with none leaves the price alone', r.status === 201 && r.body.coinsUsed === 0 && r.body.totalPrice === 1000);
  const earnOrder = r.body;
  r = await A.post(`/api/orders/${earnOrder._id}/pay`, { method: 'CARD' });
  check('card payment marks it paid', r.status === 200 && r.body.payment.status === 'PAID');
  me = await ashaDoc();
  check('nothing is earned before delivery', me.coins === 0);
  await deliver(earnOrder._id);
  me = await ashaDoc();
  const earnedNow = Math.floor(1000 * req('utils/constants').COIN_EARN_RATE);
  let fresh = await Order.findById(earnOrder._id).lean();
  check('delivery earns coins', me.coins === earnedNow && earnedNow > 0 && fresh.coinsEarned === earnedNow && fresh.coinsAwarded === true && me.coinLedger.at(-1).type === 'EARN', JSON.stringify([me.coins, earnedNow, fresh.coinsEarned]));
  r = await ADM.put(`/api/orders/${earnOrder._id}/status`, { status: 'DELIVERED' });
  me = await ashaDoc();
  check('a delivered order cannot earn twice', r.status === 400 && me.coins === earnedNow);
  r = await A.get('/api/account/coins');
  check('the wallet endpoint shows balance and history', r.status === 200 && r.body.coins === earnedNow && r.body.ledger[0].type === 'EARN');

  r = await A.post(`/api/orders/${earnOrder._id}/return`, { reason: 'Damaged or defective' });
  check('delivered orders can be returned', r.status === 201 && r.body.returnRequest.status === 'REQUESTED' && r.body.returnRequest.reason === 'Damaged or defective', JSON.stringify(r.body.returnRequest));
  r = await A.post(`/api/orders/${earnOrder._id}/return`, { reason: 'Damaged or defective' });
  check('a second return request is refused', r.status === 409);
  r = await R.post(`/api/orders/${earnOrder._id}/return`, { reason: 'Damaged or defective' });
  check("others can't return someone else's order", r.status === 403);
  r = await R.put(`/api/orders/${earnOrder._id}/return`, { decision: 'APPROVE' });
  check('only admins decide returns', r.status === 403);
  r = await ADM.put(`/api/orders/${earnOrder._id}/return`, { decision: 'REFUND' });
  check('a refund needs approval first', r.status === 400 && /Approve/.test(r.body.message), r.body.message);
  r = await ADM.put(`/api/orders/${earnOrder._id}/return`, { decision: 'REJECT' });
  check('rejecting needs a reason', r.status === 400 && /note/.test(r.body.message), r.body.message);
  r = await ADM.put(`/api/orders/${earnOrder._id}/return`, { decision: 'MAYBE' });
  check('unknown decisions are refused', r.status === 400);
  const overviewBefore = (await ADM.get('/api/admin/analytics')).body.overview;
  check('pending returns show on the dashboard', overviewBefore.returnsPending === 1 && overviewBefore.today.sales >= 1000, JSON.stringify(overviewBefore));
  r = await ADM.get('/api/orders?returnStatus=REQUESTED');
  check('admins can filter by return status', r.body.total === 1 && r.body.orders[0]._id === String(earnOrder._id));
  r = await ADM.get('/api/orders?returnStatus=ANY');
  check('admins can list every return', r.body.total === 1);
  r = await ADM.put(`/api/orders/${earnOrder._id}/return`, { decision: 'APPROVE', adminNote: 'Pickup booked' });
  check('approving moves it forward', r.status === 200 && r.body.returnRequest.status === 'APPROVED' && r.body.returnRequest.adminNote === 'Pickup booked');
  const stockBefore = (await Product.findById(serum._id).lean()).stock;
  r = await ADM.put(`/api/orders/${earnOrder._id}/return`, { decision: 'REFUND' });
  const stockAfter = (await Product.findById(serum._id).lean()).stock;
  me = await ashaDoc();
  check('refunding marks the payment refunded and restocks', r.status === 200 && r.body.returnRequest.status === 'REFUNDED' && r.body.payment.status === 'REFUNDED' && r.body.returnRequest.refundAmount === 1000 && stockAfter === stockBefore + 1, JSON.stringify([r.body.returnRequest, stockBefore, stockAfter]));
  check('coins earned on a returned order are taken back', me.coins === 0 && me.coinLedger.at(-1).type === 'REVERSAL');
  r = await ADM.put(`/api/orders/${earnOrder._id}/return`, { decision: 'REFUND' });
  check('a refund cannot be repeated', r.status === 400);
  const overviewAfter = (await ADM.get('/api/admin/analytics')).body.overview;
  check('refunded orders leave the revenue numbers', overviewAfter.today.sales === overviewBefore.today.sales - 1000 && overviewAfter.returnsPending === 0, JSON.stringify([overviewBefore.today.sales, overviewAfter.today.sales]));

  await User.updateOne({ email: 'asha@example.com' }, { $set: { coins: 200 } });
  await fillCart(A, phone, 1);
  r = await A.post('/api/orders', { shippingAddress: address(), useCoins: true });
  const usedOrder = r.body;
  check('setup: an order that used coins', usedOrder.coinsUsed === 200 && usedOrder.totalPrice === 1699, JSON.stringify([usedOrder.coinsUsed, usedOrder.totalPrice]));
  await A.post(`/api/orders/${usedOrder._id}/pay`, { method: 'CARD' });
  await deliver(usedOrder._id);
  me = await ashaDoc();
  const earned2 = Math.floor((1899 - 200) * req('utils/constants').COIN_EARN_RATE);
  check('earnings ignore the part paid with coins', me.coins === earned2, JSON.stringify([me.coins, earned2]));
  r = await A.post(`/api/orders/${usedOrder._id}/return`, { reason: 'Changed my mind', note: 'Does not fit' });
  check('a return with a note is accepted', r.status === 201 && r.body.returnRequest.note === 'Does not fit');
  r = await ADM.put(`/api/orders/${usedOrder._id}/return`, { decision: 'REJECT', adminNote: 'Opened and used' });
  check('rejecting with a note works', r.status === 200 && r.body.returnRequest.status === 'REJECTED' && r.body.returnRequest.adminNote === 'Opened and used');
  r = await ADM.put(`/api/orders/${usedOrder._id}/return`, { decision: 'APPROVE' });
  check('a rejected return cannot be approved', r.status === 400);
  r = await A.post(`/api/orders/${usedOrder._id}/return`, { reason: 'Changed my mind' });
  check('a rejected return cannot be requested again', r.status === 409);

  await fillCart(A, serum, 1);
  r = await A.post('/api/orders', { shippingAddress: address() });
  const pendingOrder = r.body;
  r = await A.post(`/api/orders/${pendingOrder._id}/return`, { reason: 'Changed my mind' });
  check('orders that are not delivered cannot be returned', r.status === 400 && /delivered/i.test(r.body.message), r.body.message);
  await A.post(`/api/orders/${pendingOrder._id}/cancel`, {});

  await fillCart(A, serum, 1);
  r = await A.post('/api/orders', { shippingAddress: address() });
  const oldOrder = r.body;
  await A.post(`/api/orders/${oldOrder._id}/pay`, { method: 'CARD' });
  await deliver(oldOrder._id);
  const stale = new Date(Date.now() - 9 * 86400000);
  await Order.updateOne({ _id: oldOrder._id, 'statusHistory.status': 'DELIVERED' }, { $set: { 'statusHistory.$.at': stale } });
  r = await A.post(`/api/orders/${oldOrder._id}/return`, { reason: 'Changed my mind' });
  check('the return window closes after the allowed days', r.status === 400 && /window/.test(r.body.message), r.body.message);
  await fillCart(A, serum, 1);
  r = await A.post('/api/orders', { shippingAddress: address() });
  const freshOrder = r.body;
  await A.post(`/api/orders/${freshOrder._id}/pay`, { method: 'CARD' });
  await deliver(freshOrder._id);
  r = await A.post(`/api/orders/${freshOrder._id}/return`, { reason: 'Because I said so' });
  check('only listed reasons are accepted', r.status === 400 && /reason/.test(r.body.message), r.body.message);
  r = await A.post(`/api/orders/${freshOrder._id}/return`, {});
  check('a reason is required', r.status === 400);
  r = await A.post(`/api/orders/${freshOrder._id}/return`, { reason: 'Size or fit issue' });
  const csv = await ADM.get('/api/admin/orders.csv');
  check('the CSV export carries coins and return status', csv.status === 200 && /Coins used,Return/.test(csv.text) && /REQUESTED/.test(csv.text) && /REJECTED/.test(csv.text));
  const customers = await ADM.get('/api/admin/customers');
  const ashaRow = customers.body.customers?.find((c) => c.email === 'asha@example.com');
  check('customer spend leaves out refunded orders', ashaRow && ashaRow.spent === 3699, JSON.stringify(ashaRow));

  for (const [s, n, x] of results) origLog(`${s}  ${n}${x && s === 'FAIL' ? '  — ' + x : ''}`);
  const bad = results.filter(([s]) => s === 'FAIL').length;
  origLog(`\n${results.length - bad}/${results.length} passed`);
  await mongoose.disconnect();
  await repl.stop();
  process.exit(bad ? 1 : 0);
})().catch((e) => { origLog('CRASH', e); process.exit(2); });
