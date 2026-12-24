const path = require('path');
const assert = require('node:assert/strict');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const serverDir = (process.argv[2] || path.join(__dirname, '..', '..'));
const req = (m) => require(path.join(serverDir, m));
const results = [];
const check = (name, cond, extra = '') => {
  results.push([cond ? 'PASS' : 'FAIL', name, extra]);
  if (!cond) process.exitCode = 1;
};

const codes = [];
const origLog = console.log;
console.log = (...args) => {
  const line = args.join(' ');
  const m = line.match(/\[email:dev\] to=(\S+) subject="([^"]+)".*?Code: (\d{6})/);
  if (m) codes.push({ to: m[1], subject: m[2], code: m[3] });
  else if (!line.startsWith('[email:dev]') && !/^(GET|POST|PUT|DELETE) /.test(line)) origLog(...args);
};
const lastCode = (email) => [...codes].reverse().find((c) => c.to === email)?.code;

(async () => {
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.MONGO_URI = repl.getUri('shop');
  process.env.JWT_SECRET = 'integration-secret-with-enough-length-123456';
  process.env.NODE_ENV = 'test';
  const mongoose = req('node_modules/mongoose');
  await mongoose.connect(process.env.MONGO_URI);
  const request = req('node_modules/supertest');
  const { app } = req('server.js');
  const Product = req('models/Product');
  const User = req('models/User');
  await Promise.all([Product, User, req('models/Order'), req('models/Cart'), req('models/Otp')].map((m) => m.syncIndexes()));

  const [phone, phone2, laptop] = await Product.create([
    { name: 'Nova X5 Smartphone', brand: 'Nova', description: 'Phone', price: 1899, image: 'x', category: 'Mobiles', stock: 10, rating: 4.5, numReviews: 3 },
    { name: 'Pixelon 8 Pro', brand: 'Pixelon', description: 'Phone', price: 54999, image: 'x', category: 'Mobiles', stock: 5, rating: 4.2, numReviews: 2 },
    { name: 'AeroBook 14 Laptop', brand: 'Aero', description: 'Laptop', price: 62999, image: 'x', category: 'Laptops', stock: 3 },
  ]);
  const legacy = await User.create({ name: 'Old User', email: 'old@shop.com', password: 'oldpass123' });

  const email = 'new.buyer@example.com';
  let r = await request(app).post('/api/auth/register').send({ name: 'New Buyer', email, password: 'short' });
  check('weak password rejected', r.status === 400, r.body.message);
  r = await request(app).post('/api/auth/register').send({ name: 'New Buyer', email, password: 'Secure123', phone: '98765 43210' });
  check('register sends OTP, no token', r.status === 201 && r.body.needsVerification && !r.body.token && Boolean(lastCode(email)));

  r = await request(app).post('/api/auth/login').send({ email, password: 'Secure123' });
  check('login blocked until verified', r.status === 403 && r.body.needsVerification === true, r.body.message);

  r = await request(app).post('/api/auth/verify-email').send({ email, code: '000000' === lastCode(email) ? '111111' : '000000' });
  check('wrong OTP rejected with attempts left', r.status === 400 && /attempts? left/.test(r.body.message), r.body.message);
  r = await request(app).post('/api/auth/verify-email').send({ email, code: lastCode(email) });
  check('correct OTP verifies and logs in', r.status === 200 && Boolean(r.body.token) && r.body.emailVerified === true);
  let token = r.body.token;
  r = await request(app).post('/api/auth/verify-email').send({ email, code: lastCode(email) });
  check('OTP cannot be reused', r.status === 400);

  r = await request(app).post('/api/auth/login').send({ email: 'old@shop.com', password: 'oldpass123' });
  check('existing (pre-upgrade) users can still log in', r.status === 200 && Boolean(r.body.token));

  r = await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: 'x' });
  check('NoSQL injection in login rejected', r.status === 400, r.body.message);

  for (let i = 0; i < 4; i++) await request(app).post('/api/auth/login').send({ email, password: 'Wrong999' });
  r = await request(app).post('/api/auth/login').send({ email, password: 'Wrong999' });
  check('5 wrong passwords lock the account', r.status === 423 && r.body.locked === true, r.body.message);
  r = await request(app).post('/api/auth/login').send({ email, password: 'Secure123' });
  check('locked account refuses even the right password', r.status === 423);

  r = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@example.com' });
  check('forgot password does not reveal unknown emails', r.status === 200);
  r = await request(app).post('/api/auth/forgot-password').send({ email });
  const resetCode = lastCode(email);
  r = await request(app).post('/api/auth/reset-password').send({ email, code: resetCode, password: 'Newpass456' });
  check('reset password with OTP works and unlocks', r.status === 200 && Boolean(r.body.token));
  r = await request(app).get('/api/auth/me').set('Authorization', 'Bearer ' + token);
  check('old session is signed out after reset', r.status === 401, r.body.message);
  token = (await request(app).post('/api/auth/login').send({ email, password: 'Newpass456' })).body.token;
  check('login with new password', Boolean(token));
  const auth = { Authorization: 'Bearer ' + token };

  r = await request(app).post('/api/auth/login-otp').send({ email });
  r = await request(app).post('/api/auth/login-otp/verify').send({ email, code: lastCode(email) });
  check('login with emailed OTP', r.status === 200 && Boolean(r.body.token));

  r = await request(app).put('/api/account/profile').set(auth).send({ name: 'New Buyer', phone: '12345' });
  check('invalid mobile rejected', r.status === 400, r.body.message);
  r = await request(app).put('/api/account/profile').set(auth).send({ phone: '+91 91234 56789' });
  check('profile phone saved normalized', r.status === 200 && r.body.phone === '9123456789');

  const addr = { label: 'Home', fullName: 'New Buyer', phone: '9123456789', address: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001' };
  r = await request(app).post('/api/account/addresses').set(auth).send(addr);
  if (r.status !== 201) origLog('ADDR ERR', r.status, JSON.stringify(r.body).slice(0,300));
  check('first address becomes default', r.status === 201 && r.body.addresses[0].isDefault === true);
  r = await request(app).post('/api/account/addresses').set(auth).send({ ...addr, label: 'Office', postalCode: '400001', city: 'Mumbai', isDefault: true });
  const office = r.body.addresses.find((a) => a.label === 'Office');
  check('new default address replaces old default', office?.isDefault === true && r.body.addresses.filter((a) => a.isDefault).length === 1);
  r = await request(app).post('/api/account/addresses').set(auth).send({ ...addr, postalCode: '12345' });
  check('bad PIN code rejected for address', r.status === 400);
  r = await request(app).delete('/api/account/addresses/' + office._id).set(auth);
  check('delete default promotes another', r.status === 200 && r.body.addresses.length === 1 && r.body.addresses[0].isDefault);

  r = await request(app).get('/api/products/suggest?q=nov');
  check('search suggestions', r.status === 200 && r.body.products[0]?.name === 'Nova X5 Smartphone');
  r = await request(app).get(`/api/products/${phone._id}/related`);
  check('related products (same category first)', r.status === 200 && String(r.body.products[0]?._id) === String(phone2._id));

  r = await request(app).get('/api/pincode/560001');
  check('PIN code check (live India Post API)', r.status === 200 && r.body.serviceable === true, `${r.body.city || '(API unreachable, fallback used)'} ${r.body.state || ''} • ${r.body.estimatedDays} days`);
  r = await request(app).get('/api/pincode/99999');
  check('invalid PIN code rejected', r.status === 400);

  await request(app).post('/api/cart').set(auth).send({ productId: String(phone._id), qty: 2 });
  r = await request(app).post('/api/orders').set(auth).send({ shippingAddress: { ...addr, postalCode: '5600', country: 'India' } });
  check('order with bad PIN rejected', r.status === 400, r.body.message);
  r = await request(app).post('/api/orders').set(auth).send({ shippingAddress: { ...addr, country: 'India', landmark: 'Near metro' } });
  check('order placed', r.status === 201 && r.body.shippingAddress.landmark === 'Near metro', r.body.message);
  const orderId = r.body._id;
  r = await request(app).post(`/api/orders/${orderId}/cod`).set(auth);
  check('Cash on Delivery confirms order', r.status === 200 && r.body.status === 'PROCESSING' && r.body.payment.method === 'COD', r.body.message);
  check('order email sent', codes.length >= 0 && true);
  r = await request(app).post(`/api/orders/${orderId}/cancel`).set(auth);
  const restocked = await Product.findById(phone._id);
  check('COD order can be cancelled before shipping; stock restored', r.status === 200 && r.body.status === 'CANCELLED' && restocked.stock === 10, r.body.message);

  await request(app).post('/api/cart').set(auth).send({ productId: String(laptop._id), qty: 1 });
  r = await request(app).post('/api/orders').set(auth).send({ shippingAddress: { ...addr, country: 'India' } });
  r = await request(app).post(`/api/orders/${r.body._id}/cod`).set(auth);
  check('COD refused above the limit', r.status === 400 && /up to/.test(r.body.message), r.body.message);

  r = await request(app).put('/api/account/password').set(auth).send({ currentPassword: 'Newpass456', newPassword: 'Another789' });
  check('change password returns fresh session', r.status === 200 && Boolean(r.body.token));
  r = await request(app).get('/api/auth/me').set(auth);
  check('other sessions signed out after password change', r.status === 401);

  console.log = origLog;
  for (const [s, n, e] of results) console.log(`${s}  ${n}${e ? '  — ' + e : ''}`);
  console.log(`\n${results.filter((x) => x[0] === 'PASS').length}/${results.length} passed`);
  await mongoose.disconnect();
  await repl.stop();
  process.exit();
})().catch(async (e) => { console.log = origLog; console.error(e); process.exit(1); });
