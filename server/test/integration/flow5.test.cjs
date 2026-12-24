/**
 * Integration test: Google sign-in, referral programme, readiness probe and
 * request ids.
 *
 * Runs against an in-memory MongoDB replica set (no real database is touched):
 *   NODE_PATH=<folder with mongodb-memory-server> node test/integration/flow5.test.cjs
 *
 * Google's own verification needs a real token signed by Google, which cannot be
 * produced in a test. So the controller's single dependency on Google
 * (`verifyGoogleIdToken`) is replaced by a fake that understands a few
 * made-up credentials. Everything else (account creation, linking, sessions,
 * rate limits, coins) runs for real.
 */
const path = require('path');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const serverDir = process.argv[2] || path.join(__dirname, '..', '..');
const req = (m) => require(path.join(serverDir, m));

// Tiny assertion collector: prints PASS/FAIL lines and sets the exit code.
const results = [];
const check = (name, cond, extra = '') => {
  results.push([cond ? 'PASS' : 'FAIL', name, extra]);
  if (!cond) process.exitCode = 1;
};

// The development email service prints each code to the console; capture them
// so the test can "read the inbox". Other noisy log lines are hidden.
const codes = [];
const origLog = console.log;
console.log = (...args) => {
  const line = args.join(' ');
  const m = line.match(/\[email:dev\] to=(\S+) subject="([^"]+)".*?Code: (\d{6})/);
  if (m) codes.push({ to: m[1], code: m[3] });
  else if (!line.startsWith('[email:dev]') && !/^[\w-]+ (GET|POST|PUT|DELETE) /.test(line) && !/^(GET|POST|PUT|DELETE) /.test(line)) origLog(...args);
};
const lastCode = (email) => [...codes].reverse().find((c) => c.to === email)?.code;

(async () => {
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.MONGO_URI = repl.getUri('shop5');
  process.env.JWT_SECRET = 'integration-secret-with-enough-length-123456';
  process.env.NODE_ENV = 'test';
  delete process.env.GOOGLE_CLIENT_ID; // start with Google sign-in "not configured"

  const mongoose = req('node_modules/mongoose');
  await mongoose.connect(process.env.MONGO_URI);
  const request = req('node_modules/supertest');
  const { app } = req('server.js');
  const User = req('models/User');
  const Product = req('models/Product');
  const googleAuth = req('services/googleAuthService');
  const { httpError } = req('utils/validation');
  await Promise.all(['Product', 'User', 'Order', 'Cart', 'Otp'].map((n) => req(`models/${n}`).syncIndexes()));

  // ---------------------------------------------------------------- probes
  let r = await request(app).get('/api/ready');
  check('readiness probe reports a connected database', r.status === 200 && r.body.status === 'ready' && r.body.database === 'connected');
  check('every response carries a request id', /^[0-9a-f-]{36}$/.test(r.headers['x-request-id'] || ''));
  r = await request(app).get('/api/health').set('X-Request-Id', 'trace-abc-12345678');
  check('a valid incoming request id is kept for tracing', r.headers['x-request-id'] === 'trace-abc-12345678');
  r = await request(app).get('/api/health').set('X-Request-Id', 'bad id with spaces!!');
  check('a malformed incoming request id is replaced', /^[0-9a-f-]{36}$/.test(r.headers['x-request-id'] || ''));

  // ------------------------------------------------- Google not configured
  r = await request(app).get('/api/config');
  check('config shows no Google client id when it is not configured', r.status === 200 && r.body.googleClientId === '');
  r = await request(app).post('/api/auth/google').send({ credential: 'a'.repeat(40) });
  check('Google sign-in answers 503 when not configured', r.status === 503, r.body.message);

  // ----------------------------------------------------- Google configured
  process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com,second.apps.googleusercontent.com';
  r = await request(app).get('/api/config');
  check('config exposes the first Google client id', r.body.googleClientId === 'test-client.apps.googleusercontent.com');
  r = await request(app).post('/api/auth/google').send({ credential: 'short' });
  check('a malformed credential is refused before any network call', r.status === 400, r.body.message);
  r = await request(app).post('/api/auth/google').send({});
  check('a missing credential is refused', r.status === 400);

  // Fake Google: the credential string decides which person "signed in".
  const people = {
    'cred-new-person-0000000000': { googleId: 'g-100', email: 'meera.google@example.com', name: 'Meera Google', avatar: 'https://lh3.example.com/meera.png' },
    'cred-new-person-renamed-00': { googleId: 'g-100', email: 'meera.google@example.com', name: 'Meera G.', avatar: 'https://lh3.example.com/meera2.png' },
    'cred-existing-password-000': { googleId: 'g-200', email: 'asha@example.com', name: 'Asha From Google', avatar: '' },
    'cred-pending-unverified-00': { googleId: 'g-300', email: 'pending@example.com', name: 'Pending Person', avatar: '' },
    'cred-blocked-person-000000': { googleId: 'g-400', email: 'blocked@example.com', name: 'Blocked Person', avatar: '' },
    'cred-referred-person-00000': { googleId: 'g-500', email: 'friend@example.com', name: 'Friend Buyer', avatar: '' },
  };
  const realVerify = googleAuth.verifyGoogleIdToken;
  googleAuth.verifyGoogleIdToken = async (credential) => {
    if (people[credential]) return people[credential];
    throw httpError(401, 'We could not verify your Google sign-in. Please try again.');
  };

  r = await request(app).post('/api/auth/google').send({ credential: 'x'.repeat(30) });
  check('an unverifiable Google token is rejected with 401', r.status === 401);

  // ---- first-time Google user: account is created and verified
  r = await request(app).post('/api/auth/google').send({ credential: 'cred-new-person-0000000000' });
  const meera = r.body;
  check('first Google sign-in creates an account and returns a session', r.status === 200 && Boolean(meera.token) && meera.email === 'meera.google@example.com' && meera.name === 'Meera Google', JSON.stringify(r.body).slice(0, 120));
  check('the profile reports the Google link, picture and no password yet', meera.googleLinked === true && meera.hasPassword === false && meera.avatar === 'https://lh3.example.com/meera.png' && meera.emailVerified === true);
  check('the response never contains the password hash', !('password' in meera));
  let doc = await User.findOne({ email: 'meera.google@example.com' });
  check('the stored account is marked as Google-created', doc.authProvider === 'google' && doc.passwordSet === false && doc.googleId === 'g-100' && doc.emailVerified === true);
  check('the placeholder password is hashed and not guessable', doc.password.startsWith('$2') && !(await doc.matchPassword('password')));
  r = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${meera.token}`);
  check('the Google session token works on protected routes', r.status === 200 && r.body.email === 'meera.google@example.com');

  // ---- same person again: same account, fresh picture/name rules
  r = await request(app).post('/api/auth/google').send({ credential: 'cred-new-person-renamed-00' });
  check('a returning Google user gets the same account (no duplicate)', r.status === 200 && r.body._id === meera._id && (await User.countDocuments({ email: 'meera.google@example.com' })) === 1);
  check('the picture is refreshed on each sign-in', r.body.avatar === 'https://lh3.example.com/meera2.png');

  // ---- Google-only accounts cannot use the password form
  r = await request(app).post('/api/auth/login').send({ email: 'meera.google@example.com', password: 'Whatever123' });
  check('password login for a Google-only account explains what to do', r.status === 400 && r.body.useGoogle === true && /Google/.test(r.body.message), r.body.message);
  r = await request(app).post('/api/auth/forgot-password').send({ email: 'meera.google@example.com' });
  const resetCode = lastCode('meera.google@example.com');
  check('such an account can still reset to set a password', r.status === 200 && Boolean(resetCode));
  r = await request(app).post('/api/auth/reset-password').send({ email: 'meera.google@example.com', code: resetCode, password: 'Chosen12345' });
  check('resetting sets a real password and keeps the Google link', r.status === 200 && r.body.hasPassword === true && r.body.googleLinked === true);
  r = await request(app).post('/api/auth/login').send({ email: 'meera.google@example.com', password: 'Chosen12345' });
  check('password login works after the reset', r.status === 200 && Boolean(r.body.token));

  // ---- linking Google to an existing verified password account
  const asha = await User.create({ name: 'Asha Buyer', email: 'asha@example.com', password: 'Secure123', emailVerified: true });
  r = await request(app).post('/api/auth/google').send({ credential: 'cred-existing-password-000' });
  doc = await User.findById(asha._id);
  check('Google links to the existing account with the same verified email', r.status === 200 && r.body._id === String(asha._id) && doc.googleId === 'g-200');
  check('the account keeps its own name and its password still works', doc.name === 'Asha Buyer' && (await doc.matchPassword('Secure123')) && doc.passwordSet === true);

  // ---- account-takeover protection for never-verified registrations
  r = await request(app).post('/api/auth/register').send({ name: 'Squatter', email: 'pending@example.com', password: 'Squat12345' });
  check('an unverified registration exists first', r.status === 201 && r.body.needsVerification === true);
  const oldSession = await User.findOne({ email: 'pending@example.com' }).lean();
  r = await request(app).post('/api/auth/google').send({ credential: 'cred-pending-unverified-00' });
  doc = await User.findOne({ email: 'pending@example.com' });
  check('the real owner can sign in with Google and the account becomes verified', r.status === 200 && doc.emailVerified === true && doc.googleId === 'g-300');
  check("the squatter's password is replaced and old sessions are invalidated", !(await doc.matchPassword('Squat12345')) && doc.tokenVersion === (oldSession.tokenVersion || 0) + 1 && doc.passwordSet === false);

  // ---- suspended accounts stay suspended
  await User.create({ name: 'Blocked Person', email: 'blocked@example.com', password: 'Secure123', emailVerified: true, blocked: true });
  r = await request(app).post('/api/auth/google').send({ credential: 'cred-blocked-person-000000' });
  check('a suspended account cannot sign in with Google', r.status === 403, r.body.message);

  // ------------------------------------------------------ referral programme
  const request2 = (token) => ({
    get: (u) => request(app).get(u).set('Authorization', `Bearer ${token}`),
    post: (u, b) => request(app).post(u).set('Authorization', `Bearer ${token}`).send(b || {}),
    put: (u, b) => request(app).put(u).set('Authorization', `Bearer ${token}`).send(b || {}),
    del: (u) => request(app).delete(u).set('Authorization', `Bearer ${token}`),
  });
  const MEERA = request2((await request(app).post('/api/auth/login').send({ email: 'meera.google@example.com', password: 'Chosen12345' })).body.token);
  r = await MEERA.get('/api/account/referral');
  const code = r.body.code;
  check('every user can fetch an invite code', r.status === 200 && /^[A-HJ-NP-Z2-9]{8}$/.test(code) && r.body.bonus === 100 && r.body.invited === 0, JSON.stringify(r.body));
  r = await MEERA.get('/api/account/referral');
  check('the invite code is stable between requests', r.body.code === code);
  r = await request(app).get('/api/account/referral');
  check('the invite code needs a login', r.status === 401);
  r = await request(app).get('/api/config');
  check('config shows the referral bonus', r.body.referralBonus === 100);

  // a friend joins through Google with Meera's code (lower case + spaces are tolerated)
  r = await request(app).post('/api/auth/google').send({ credential: 'cred-referred-person-00000', referralCode: ` ${code.toLowerCase()} ` });
  const friend = r.body;
  const friendDoc = await User.findById(friend._id);
  check('a new Google user can arrive through a referral code', r.status === 200 && String(friendDoc.referredBy) === String((await User.findOne({ email: 'meera.google@example.com' }))._id));
  r = await MEERA.get('/api/account/referral');
  check('the referrer sees one invited friend and nothing rewarded yet', r.body.invited === 1 && r.body.rewarded === 0 && r.body.earned === 0);
  // a self-referral and an unknown code are ignored without blocking sign-up
  r = await request(app).post('/api/auth/register').send({ name: 'Typo Person', email: 'typo@example.com', password: 'Typo123456', referralCode: 'ZZZZZZZZ' });
  check('an unknown referral code never blocks registration', r.status === 201 && !(await User.findOne({ email: 'typo@example.com' })).referredBy);

  // the friend places and receives a first order
  const [serum] = await Product.create([{ name: 'Glow Serum', brand: 'Aura', description: 'Serum', price: 1000, mrp: 1200, image: '/x.svg', category: 'Skincare', stock: 20 }]);
  await User.create({ name: 'Boss', email: 'boss@shop.com', password: 'admin12345', isAdmin: true, emailVerified: true });
  const ADM = request2((await request(app).post('/api/auth/login').send({ email: 'boss@shop.com', password: 'admin12345' })).body.token);
  const FRIEND = request2(friend.token);
  const address = { fullName: 'Friend Buyer', phone: '9876500002', address: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001', country: 'India' };
  const deliver = async (id) => { for (const status of ['PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']) await ADM.put(`/api/orders/${id}/status`, { status }); };
  const buyAndDeliver = async () => {
    await FRIEND.del('/api/cart');
    await FRIEND.post('/api/cart', { productId: String(serum._id), qty: 1 });
    const order = (await FRIEND.post('/api/orders', { shippingAddress: address })).body;
    await FRIEND.post(`/api/orders/${order._id}/cod`);
    await deliver(order._id);
    return order;
  };
  await buyAndDeliver();
  // the reward runs in the background after the response, so give it a moment
  await new Promise((resolve) => setTimeout(resolve, 600));
  const after = await User.findById(friend._id).lean();
  const referrer = await User.findOne({ email: 'meera.google@example.com' }).lean();
  const earnedByPurchase = 20; // 2% of the 1000 order, see COIN_EARN_RATE
  check('the friend receives the referral bonus on the first delivered order', after.coins >= 100 && after.coinLedger.some((e) => e.type === 'BONUS' && e.amount === 100), JSON.stringify(after.coinLedger.map((e) => [e.type, e.amount])));
  check('the referrer receives the same bonus', referrer.coins === 100 && referrer.coinLedger.some((e) => e.type === 'BONUS' && /friend/i.test(e.note)), JSON.stringify(referrer.coinLedger));
  check('the purchase coins are still credited as before', after.coinLedger.some((e) => e.type === 'EARN' && e.amount === earnedByPurchase));
  r = await MEERA.get('/api/account/referral');
  check('the stats now show one rewarded friend and the coins earned', r.body.invited === 1 && r.body.rewarded === 1 && r.body.earned === 100, JSON.stringify(r.body));

  // a second delivered order must not pay the bonus again
  await buyAndDeliver();
  await new Promise((resolve) => setTimeout(resolve, 600));
  const again = await User.findById(friend._id).lean();
  const referrerAgain = await User.findOne({ email: 'meera.google@example.com' }).lean();
  check('the bonus is paid only once per referred customer', again.coinLedger.filter((e) => e.type === 'BONUS').length === 1 && referrerAgain.coins === 100);

  // the real verifier still refuses a credential of nonsense length without hitting the network
  googleAuth.verifyGoogleIdToken = realVerify;
  let refused = false;
  try { await realVerify('tiny'); } catch (error) { refused = error.statusCode === 400; }
  check('the real verifier rejects a malformed credential locally', refused);

  for (const [s, n, x] of results) origLog(`${s}  ${n}${x && s === 'FAIL' ? '  — ' + x : ''}`);
  const bad = results.filter(([s]) => s === 'FAIL').length;
  origLog(`\n${results.length - bad}/${results.length} passed`);
  await mongoose.disconnect();
  await repl.stop();
  process.exit(bad ? 1 : 0);
})().catch((e) => { origLog('CRASH', e); process.exit(2); });
