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
  process.env.MONGO_URI = repl.getUri('shop2');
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
  const Message = req('models/Message');
  await Promise.all(['Product', 'User', 'Order', 'Cart', 'Coupon', 'Message', 'Subscriber'].map((n) => req(`models/${n}`).syncIndexes()));

  const [serum, phone] = await Product.create([
    { name: 'Glow Serum', brand: 'Aura', description: 'Serum', price: 400, mrp: 500, image: 'x', category: 'Skincare', stock: 10 },
    { name: 'Nova X5', brand: 'Nova', description: 'Phone', price: 1899, mrp: 2199, image: 'x', category: 'Mobiles', stock: 5 },
  ]);
  await Coupon.create([
    { code: 'WELCOME10', type: 'PERCENT', value: 10, minOrderValue: 500, maxDiscount: 200, usageLimit: 5, description: '10% off' },
    { code: 'FREESHIP', type: 'SHIP', value: 0, minOrderValue: 100 },
    { code: 'SECRET5', type: 'FIXED', value: 5, isPublic: false },
  ]);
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

  let r = await request(app).get('/api/config');
  check('config exposes pricing and public offers', r.status === 200 && r.body.freeShippingMin === 500 && r.body.codFee >= 0 && r.body.sandboxPayments === true && r.body.offers.some((o) => o.code === 'WELCOME10') && !r.body.offers.some((o) => o.code === 'SECRET5'), JSON.stringify(r.body.offers?.map((o) => o.code)));
  r = await request(app).get('/api/coupons/offers');
  check('offers list hides private coupons', r.status === 200 && r.body.offers.length === 2);
  r = await request(app).get(`/api/products?ids=${serum._id},${phone._id},notanid`);
  check('products can be fetched by ids', r.status === 200 && r.body.products.length === 2);

  await fillCart(A, serum, 1);
  r = await A.post('/api/orders/quote', { pincode: '560001' });
  check('quote: ₹400 cart pays flat shipping', r.status === 200 && r.body.itemsPrice === 400 && r.body.shipping === 40 && r.body.total === 440 && r.body.freeShipRemaining === 100, JSON.stringify(r.body));
  check('quote: savings counts MRP gap', r.body.savings === 100);
  r = await A.post('/api/orders/quote', { pincode: '560001', couponCode: 'WELCOME10' });
  check('quote: coupon below minimum is explained, not applied', r.body.discount === 0 && /Minimum order value/.test(r.body.couponError), r.body.couponError);
  r = await A.post('/api/orders/quote', { pincode: '560001', couponCode: 'FREESHIP' });
  check('quote: free-shipping coupon removes the fee', r.body.shipping === 0 && r.body.total === 400 && r.body.couponCode === 'FREESHIP');
  r = await A.post('/api/orders/quote', { pincode: '560001', delivery: 'EXPRESS' });
  check('quote: express costs more and has a 1-2 day window', r.body.delivery === 'EXPRESS' && r.body.shipping === 99 && r.body.options.express.minDays === 1, JSON.stringify(r.body.options.express));
  r = await A.post('/api/orders/quote', { pincode: '744101', delivery: 'EXPRESS', method: 'COD' });
  check('quote: remote PIN drops express and refuses COD', r.body.delivery === 'STANDARD' && /not available/.test(r.body.deliveryError) && r.body.cod.available === false);
  r = await A.post('/api/orders/quote', { pincode: '560001', method: 'COD' });
  check('quote: COD adds the handling fee', r.body.codFee === r.body.cod.fee && r.body.total === 440 + r.body.cod.fee);
  r = await R.post('/api/orders/quote', {});
  check('quote with an empty cart is rejected', r.status === 400);
  r = await request(app).post('/api/orders/quote').send({});
  check('quote needs a login', r.status === 401);

  r = await A.post('/api/orders', { shippingAddress: address('744101'), delivery: 'EXPRESS' });
  check('express order for a remote PIN is refused', r.status === 400 && /Express/.test(r.body.message), r.body.message);
  r = await A.post('/api/orders', { shippingAddress: address(), delivery: 'EXPRESS', couponCode: 'FREESHIP' });
  const expressOrder = r.body;
  check('express order placed with order number and window', r.status === 201 && /^SN\d{8}$/.test(expressOrder.orderNo) && expressOrder.delivery.method === 'EXPRESS' && Boolean(expressOrder.delivery.from) && expressOrder.shippingPrice === 99 && expressOrder.totalPrice === 499, JSON.stringify([expressOrder.orderNo, expressOrder.shippingPrice, expressOrder.totalPrice]));
  check('history starts with a note', expressOrder.statusHistory[0].note.startsWith('Order placed'));

  r = await R.post('/api/orders/upi/verify', { upiId: 'ravi@okaxis' });
  check('VPA verify works', r.status === 200 && r.body.valid && r.body.app === 'Google Pay');
  r = await R.post('/api/orders/upi/verify', { upiId: 'ravi@nobank' });
  check('VPA with unknown handle rejected', r.status === 200 && r.body.valid === false);
  r = await R.post(`/api/orders/${expressOrder._id}/upi/collect`, { upiId: 'ravi@okaxis' });
  check("another customer can't pay for my order", r.status === 403);
  r = await A.post(`/api/orders/${expressOrder._id}/upi/respond`, { action: 'approve' });
  check('respond without a request is refused', r.status === 409);
  r = await A.post(`/api/orders/${expressOrder._id}/upi/collect`, { upiId: 'bad id' });
  check('collect with a bad UPI ID is refused', r.status === 400);
  r = await A.post(`/api/orders/${expressOrder._id}/upi/collect`, { upiId: 'fail@nestpay' });
  check('collect request created and waits for approval', r.status === 201 && r.body.status === 'AWAITING_APPROVAL' && r.body.app === 'NestPay test bank', JSON.stringify(r.body));
  r = await A.post(`/api/orders/${expressOrder._id}/upi/respond`, { action: 'approve' });
  check('a fail@ UPI ID is declined by the bank and the order stays payable', r.body.status === 'FAILED' && /insufficient funds/.test(r.body.failureReason) && r.body.orderStatus === 'PENDING_PAYMENT', JSON.stringify(r.body));
  r = await A.post(`/api/orders/${expressOrder._id}/upi/collect`, { upiId: 'asha@ybl' });
  r = await A.post(`/api/orders/${expressOrder._id}/upi/respond`, { action: 'decline' });
  check('customer can decline the request', r.body.status === 'FAILED' && /declined/.test(r.body.failureReason));
  await A.post(`/api/orders/${expressOrder._id}/upi/collect`, { upiId: 'asha@ybl' });
  r = await A.get(`/api/orders/${expressOrder._id}/upi`);
  check('status endpoint reports the open request', r.body.status === 'AWAITING_APPROVAL' && r.body.vpa === 'asha@ybl');
  r = await A.post(`/api/orders/${expressOrder._id}/upi/respond`, { action: 'approve' });
  check('approve pays the order with an NP reference', r.status === 200 && r.body.status === 'SUCCESS' && r.body.orderStatus === 'PAID' && /^NP[0-9A-F]{10}$/.test(r.body.transactionId), JSON.stringify(r.body).slice(0, 200));
  let fresh = await Order.findById(expressOrder._id).lean();
  check('paid order records method, payment status and history note', fresh.payment.method === 'UPI' && fresh.payment.status === 'PAID' && fresh.statusHistory.at(-1).note.includes('asha@ybl'));
  r = await A.post(`/api/orders/${expressOrder._id}/upi/respond`, { action: 'approve' });
  check('cannot approve twice', r.status === 409);

  await Order.updateOne({ _id: expressOrder._id }, { $set: { 'payment.upi.status': 'AWAITING_APPROVAL', status: 'PENDING_PAYMENT', 'payment.upi.expiresAt': new Date(Date.now() - 1000) } });
  r = await A.post(`/api/orders/${expressOrder._id}/upi/respond`, { action: 'approve' });
  check('an old request is reported as expired', r.body.status === 'EXPIRED' && /timed out/.test(r.body.failureReason), JSON.stringify(r.body));
  await Order.updateOne({ _id: expressOrder._id }, { $set: { status: 'PAID', 'payment.upi.status': 'SUCCESS' } });

  r = await A.put(`/api/orders/${expressOrder._id}/status`, { status: 'SHIPPED' });
  check('customers cannot change order status', r.status === 403);
  r = await ADM.put(`/api/orders/${expressOrder._id}/status`, { status: 'DELIVERED' });
  check('cannot skip from paid to delivered', r.status === 400);
  const chain = [['PROCESSING', ''], ['PACKED', 'Packed in a tamper-proof bag'], ['SHIPPED', ''], ['OUT_FOR_DELIVERY', ''], ['DELIVERED', '']];
  let ok = true;
  for (const [status, note] of chain) { r = await ADM.put(`/api/orders/${expressOrder._id}/status`, { status, note }); ok = ok && r.status === 200 && r.body.status === status; }
  fresh = await Order.findById(expressOrder._id).lean();
  check('admin can walk the full status chain with notes', ok && fresh.statusHistory.length >= 7 && fresh.statusHistory.some((h) => h.note === 'Packed in a tamper-proof bag') && fresh.statusHistory.at(-1).status === 'DELIVERED');
  r = await A.post(`/api/orders/${expressOrder._id}/cancel`, { reason: 'changed my mind' });
  check('a delivered order cannot be cancelled', r.status === 400);

  await fillCart(A, serum, 2);
  r = await A.post('/api/orders', { shippingAddress: address(), couponCode: 'WELCOME10' });
  const second = r.body;
  check('coupon order: discount, free shipping and stock held', r.status === 201 && second.discountPrice === 80 && second.shippingPrice === 40 - 40 + 0 && second.totalPrice === 720, JSON.stringify([second.discountPrice, second.shippingPrice, second.totalPrice]));
  let c = await Coupon.findOne({ code: 'WELCOME10' }).lean();
  check('coupon use is counted', c.usedCount === 1 && c.usedBy.length === 1);
  let p = await Product.findById(serum._id).lean();
  check('stock is reserved', p.stock === 10 - 1 - 2 + 0 || p.stock === 7, String(p.stock));
  r = await A.post(`/api/orders/${second._id}/cancel`, { reason: 'Ordered by mistake' });
  check('cancel stores the reason and voids the payment', r.status === 200 && r.body.status === 'CANCELLED' && r.body.cancelReason === 'Ordered by mistake' && r.body.payment.status === 'VOID' && r.body.statusHistory.at(-1).note === 'Order cancelled', JSON.stringify(r.body.payment));
  c = await Coupon.findOne({ code: 'WELCOME10' }).lean();
  check('cancelling gives the coupon back', c.usedCount === 0 && c.usedBy.length === 0);
  p = await Product.findById(serum._id).lean();
  check('cancelling restores stock', p.stock === 9, String(p.stock));

  await fillCart(A, phone, 1);
  r = await A.post('/api/orders', { shippingAddress: address('744101') });
  const remote = r.body;
  r = await A.post(`/api/orders/${remote._id}/cod`);
  check('COD refused for a remote PIN', r.status === 400 && /not available for this PIN/.test(r.body.message), r.body.message);
  r = await A.post(`/api/orders/${remote._id}/cancel`, {});
  check('cancel without a reason works', r.status === 200 && r.body.cancelReason === '');

  await fillCart(A, serum, 1);
  r = await A.post('/api/orders', { shippingAddress: address() });
  const cod = r.body;
  r = await A.post(`/api/orders/${cod._id}/cod`);
  check('COD adds the handling fee and confirms', r.status === 200 && r.body.status === 'PROCESSING' && r.body.codFee > 0 && r.body.totalPrice === 440 + r.body.codFee && r.body.payment.status === 'PENDING', JSON.stringify([r.body.codFee, r.body.totalPrice]));
  for (const status of ['PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']) await ADM.put(`/api/orders/${cod._id}/status`, { status });
  fresh = await Order.findById(cod._id).lean();
  check('delivering a COD order collects the cash', fresh.payment.status === 'PAID' && Boolean(fresh.payment.paidAt));

  await fillCart(A, serum, 1);
  r = await A.post('/api/orders', { shippingAddress: address('411001') });
  const toPay = r.body;
  r = await A.post(`/api/orders/${toPay._id}/pay`, { method: 'CARD' });
  check('mock card payment marks the order paid', r.status === 200 && r.body.payment.status === 'PAID');
  r = await A.post(`/api/orders/${toPay._id}/cancel`, { reason: 'Found cheaper' });
  check('cancelling a paid order refunds it and restocks', r.body.payment.status === 'REFUNDED' && /refund/i.test(r.body.statusHistory.at(-1).note), r.body.statusHistory?.at(-1)?.note);

  r = await request(app).post('/api/orders/track').send({ orderNo: expressOrder.orderNo, contact: 'nobody@example.com' });
  check('tracking with the wrong contact fails', r.status === 404);
  r = await request(app).post('/api/orders/track').send({ orderNo: expressOrder.orderNo.toLowerCase(), contact: 'ASHA@example.com' });
  check('tracking by order number and email works', r.status === 200 && r.body.orderNo === expressOrder.orderNo && r.body.items[0].name === 'Glow Serum' && r.body.status === 'DELIVERED');
  r = await request(app).post('/api/orders/track').send({ orderNo: expressOrder.orderNo, contact: '+91 98765 00001' });
  check('tracking by phone works', r.status === 200);
  check('tracking response carries no email, phone or street', !/asha@example|9876500001|MG Road/.test(JSON.stringify(r.body)));
  r = await request(app).post('/api/orders/track').send({ orderNo: expressOrder.orderNo, contact: '12345' });
  check('a short contact is never a match', r.status === 404);
  r = await request(app).get(`/api/orders/track/${expressOrder.orderNo}`);
  check('public status lookup accepts the order number', r.status === 200 && r.body.status === 'DELIVERED' && !r.body.items);

  r = await A.get(`/api/orders/${expressOrder.orderNo}`);
  check('owner can open an order by number', r.status === 200 && r.body.orderNo === expressOrder.orderNo);
  r = await R.get(`/api/orders/${expressOrder.orderNo}`);
  check("others can't open it", r.status === 403);

  r = await ADM.get(`/api/orders?search=${expressOrder.orderNo}`);
  check('admin searches by order number', r.body.total === 1);
  r = await ADM.get('/api/orders?search=Asha');
  check('admin searches by customer name', r.body.total >= 3);
  r = await ADM.get('/api/orders?method=COD');
  check('admin filters by payment method', r.body.total === 1 && r.body.orders[0].payment.method === 'COD');
  r = await ADM.get('/api/orders?paymentStatus=REFUNDED');
  check('admin filters by payment status', r.body.total === 1);
  r = await ADM.get('/api/admin/orders.csv?status=DELIVERED');
  check('CSV export is a download with BOM and the delivered orders', r.status === 200 && /text\/csv/.test(r.headers['content-type']) && /attachment/.test(r.headers['content-disposition']) && r.text.startsWith('\uFEFF') && r.text.includes(expressOrder.orderNo) && r.text.trim().split('\r\n').length === 3, r.text.slice(0, 120));
  r = await A.get('/api/admin/orders.csv');
  check('CSV export is admin only', r.status === 403);

  r = await ADM.post('/api/coupons', { code: 'ship20', type: 'SHIP', minOrderValue: 200, description: 'Ship it' });
  const shipCoupon = r.body;
  check('admin creates a free-shipping coupon', r.status === 201 && shipCoupon.code === 'SHIP20' && shipCoupon.value === 0);
  r = await ADM.post('/api/coupons', { code: 'SHIP20', type: 'SHIP' });
  check('duplicate coupon codes are refused', r.status === 409);
  r = await ADM.post('/api/coupons', { code: 'BAD', type: 'PERCENT', value: 150 });
  check('invalid coupon values are refused', r.status === 400);
  r = await ADM.put(`/api/coupons/${shipCoupon._id}`, { active: false, description: 'Paused' });
  check('admin pauses a coupon', r.status === 200 && r.body.active === false && r.body.description === 'Paused' && r.body.code === 'SHIP20');
  r = await A.post('/api/coupons/validate', { code: 'SHIP20', subtotal: 900 });
  check('a paused coupon is refused', r.status === 400 && /inactive/.test(r.body.message));
  r = await ADM.put(`/api/coupons/${shipCoupon._id}`, { active: true });
  r = await A.post('/api/coupons/validate', { code: 'SHIP20', subtotal: 900 });
  check('validate reports free shipping', r.status === 200 && r.body.freeShipping === true && r.body.discount === 0);
  r = await A.post('/api/coupons/validate', { code: 'NOPE', subtotal: 900 });
  check('unknown coupon is a 404', r.status === 404);
  r = await A.post('/api/coupons', { code: 'HACK', type: 'FIXED', value: 5 });
  check('customers cannot create coupons', r.status === 403);
  r = await ADM.del(`/api/coupons/${shipCoupon._id}`);
  check('admin deletes a coupon', r.status === 200 && !(await Coupon.exists({ code: 'SHIP20' })));

  r = await request(app).post('/api/contact').send({ name: 'Zed', email: 'bad', message: 'hello there friend' });
  check('contact form validates the email', r.status === 400);
  r = await request(app).post('/api/contact').send({ name: 'Zed', email: 'zed@example.com', message: 'short' });
  check('contact form wants a real message', r.status === 400);
  r = await request(app).post('/api/contact').send({ name: 'Zed', email: 'zed@example.com', subject: 'Order SN1', message: 'Where is my parcel? It has been a week.' });
  check('contact form saves a message', r.status === 201 && (await Message.countDocuments()) === 1);
  r = await ADM.get('/api/admin/messages?status=unread');
  const msg = r.body.messages[0];
  check('admin sees the unread message', r.body.unread === 1 && msg.subject === 'Order SN1');
  r = await ADM.put(`/api/admin/messages/${msg._id}`, { read: true });
  check('admin marks it read', r.status === 200 && r.body.read === true);
  r = await ADM.get('/api/admin/messages?status=unread');
  check('unread list is now empty', r.body.total === 0 && r.body.unread === 0);
  r = await A.get('/api/admin/messages');
  check('inbox is admin only', r.status === 403);
  r = await ADM.del(`/api/admin/messages/${msg._id}`);
  check('admin deletes the message', r.status === 200 && (await Message.countDocuments()) === 0);

  r = await request(app).post('/api/newsletter').send({ email: 'Fan@Example.com' });
  check('newsletter sign-up', r.status === 201 && r.body.alreadySubscribed === false);
  r = await request(app).post('/api/newsletter').send({ email: 'fan@example.com' });
  check('newsletter is idempotent', r.status === 200 && r.body.alreadySubscribed === true);
  r = await request(app).post('/api/newsletter').send({ email: 'nope' });
  check('newsletter validates the email', r.status === 400);
  r = await ADM.get('/api/admin/subscribers');
  check('admin lists subscribers', r.body.total === 1 && r.body.subscribers[0].email === 'fan@example.com');
  r = await ADM.get('/api/admin/subscribers.csv');
  check('subscribers CSV', r.status === 200 && r.text.includes('fan@example.com') && /text\/csv/.test(r.headers['content-type']));

  r = await ADM.get('/api/admin/customers');
  const ravi_ = r.body.customers.find((x) => x.email === 'ravi@example.com');
  check('customers list shows block state', ravi_ && ravi_.blocked === false);
  r = await ADM.put(`/api/admin/customers/${ravi_._id}/block`, { blocked: true });
  check('admin blocks a customer', r.status === 200 && r.body.blocked === true);
  r = await R.get('/api/cart');
  check('blocked customer loses the session', r.status === 401 || r.status === 403, String(r.status));
  r = await request(app).post('/api/auth/login').send({ email: 'ravi@example.com', password: 'Secure123' });
  check('blocked customer cannot sign in', r.status === 403 && /suspended/.test(r.body.message), r.body.message);
  r = await ADM.put(`/api/admin/customers/${ravi_._id}/block`, { blocked: false });
  r = await request(app).post('/api/auth/login').send({ email: 'ravi@example.com', password: 'Secure123' });
  check('unblocked customer can sign in again', r.status === 200 && Boolean(r.body.token));
  const adminUser = await User.findOne({ email: 'boss@shop.com' });
  r = await ADM.put(`/api/admin/customers/${adminUser._id}/block`, { blocked: true });
  check('admins cannot be blocked', r.status === 400);

  const buyer = as(asha);
  r = await buyer.post(`/api/products/${serum._id}/reviews`, { rating: 5, comment: 'Lovely serum, skin feels soft.' });
  check('verified buyer can review', r.status === 201, r.body.message);
  r = await request(app).get(`/api/products/${serum._id}/reviews`);
  check('review is flagged verified-buyer from real orders', r.body.reviews.length === 1 && r.body.reviews[0].verified === true && !('user' in r.body.reviews[0]), JSON.stringify(r.body.reviews));

  r = await ADM.get('/api/admin/analytics?period=30d');
  const o = r.body.overview;
  check('analytics overview has the new dashboard numbers', r.status === 200 && o.today.orders >= 1 && o.paymentMix.length >= 1 && Array.isArray(o.lowStock) && o.unreadMessages === 0 && o.subscribers === 1 && o.codPending.orders === 0, JSON.stringify(o).slice(0, 220));

  r = await request(app).get('/api/pincode/744101');
  check('pincode check reports remote areas (no COD, no express)', r.status === 200 && r.body.codAvailable === false && r.body.express === null && r.body.remote === true, JSON.stringify(r.body).slice(0, 160));
  r = await request(app).get('/api/pincode/560001');
  check('pincode check gives delivery windows', r.body.standard.minDays === 2 && r.body.express.maxDays === 2 && r.body.codAvailable === true);

  r = await request(app).post('/api/coupons/validate').send({ code: 'WELCOME10', subtotal: 1000 });
  check('guests can validate a coupon without signing in', r.status === 200 && r.body.discount === 100 && r.body.code === 'WELCOME10', JSON.stringify(r.body));
  r = await request(app).post('/api/coupons/validate').set('Authorization', 'Bearer not-a-real-token').send({ code: 'WELCOME10', subtotal: 1000 });
  check('a bad token is treated as a guest for coupon validation', r.status === 200 && r.body.discount === 100, JSON.stringify(r.body));
  r = await request(app).post('/api/coupons/validate').send({ code: 'FREESHIP', subtotal: 50 });
  check('guest coupon minimum order is enforced', r.status === 400 && /Minimum/.test(r.body.message), JSON.stringify(r.body));
  r = await request(app).post('/api/orders').send({});
  check('creating an order still requires sign in', r.status === 401);
  r = await request(app).post('/api/orders/quote').send({});
  check('quotes still require sign in', r.status === 401);

  for (const [s, n, x] of results) origLog(`${s}  ${n}${x && s === 'FAIL' ? '  — ' + x : ''}`);
  const bad = results.filter(([s]) => s === 'FAIL').length;
  origLog(`\n${results.length - bad}/${results.length} passed`);
  await mongoose.disconnect();
  await repl.stop();
  process.exit(bad ? 1 : 0);
})().catch((e) => { origLog('CRASH', e); process.exit(2); });
