/**
 * Integration test for the safety rails of `npm run seed` (server/seed/seed.js).
 *
 * The seed script deletes data and used to create the published demo admin
 * (admin@shop.com / admin123) on any database, including a live one. The rules
 * checked here:
 *   1. seeding an EMPTY database works and loads the full catalogue;
 *   2. seeding a database that already has users is refused unless confirmed;
 *   3. SEED_CONFIRM=yes allows a deliberate re-seed;
 *   4. in production the default demo credentials are never used;
 *   5. in production with explicit credentials only that admin is created.
 *
 * Each run happens in a child process, exactly as `npm run seed` would, against
 * a throw-away in-memory MongoDB. No real database is touched.
 */
const path = require('path');
const { spawnSync } = require('child_process');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const serverDir = process.argv[2] || path.join(__dirname, '..', '..');
const req = (m) => require(path.join(serverDir, m));
const results = [];
const check = (name, cond, extra = '') => {
  results.push([cond ? 'PASS' : 'FAIL', name, extra]);
  if (!cond) process.exitCode = 1;
};

// Run the seed script as a separate process with the given environment.
const runSeed = (uri, env = {}, args = []) =>
  spawnSync(process.execPath, [path.join(serverDir, 'seed', 'seed.js'), ...args], {
    cwd: serverDir,
    env: { PATH: process.env.PATH, MONGO_URI: uri, ...env },
    encoding: 'utf8',
    timeout: 120000,
  });

(async () => {
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const uri = repl.getUri('seedtest');
  const mongoose = req('node_modules/mongoose');
  await mongoose.connect(uri);
  const User = req('models/User');
  const Product = req('models/Product');
  // Build the collections and indexes first. On a brand-new in-memory database the first
  // heavy write (1,305 products) can stall while mongod creates its files, which is a
  // test-environment effect and not something a real database does.
  await Promise.all(['User', 'Product', 'Review', 'Cart', 'Order', 'Coupon', 'Wishlist', 'RecentView'].map((n) => req(`models/${n}`).syncIndexes()));
  await Product.create({ name: 'Warm-up', brand: 'X', description: 'x', price: 1, image: '/x.svg', category: 'Makeup', stock: 1 });
  await Product.deleteMany({});

  // 1. empty database. A brand-new in-memory replica set can time out the very first
  // connection while it finishes electing a primary, so allow one retry.
  let r = runSeed(uri, { NODE_ENV: 'development' });
  if (r.status !== 0 && /Timeout/.test(r.stderr)) r = runSeed(uri, { NODE_ENV: 'development' });
  check('seeding an empty database succeeds', r.status === 0, r.stderr.slice(0, 200));
  check('the full 1,305-product catalogue is loaded', (await Product.countDocuments()) === 1305);
  check('development gets the documented demo accounts', (await User.countDocuments({ email: { $in: ['admin@shop.com', 'user@shop.com'] } })) === 2);

  // 2. the database is now "in use"
  await User.create({ name: 'Real Customer', email: 'real@example.com', password: 'Secure12345', emailVerified: true });
  r = runSeed(uri, { NODE_ENV: 'development' });
  check('seeding a database that has users is refused', r.status === 1 && /already has/.test(r.stderr), r.stderr.slice(0, 200));
  check('the refusal leaves the data untouched', Boolean(await User.findOne({ email: 'real@example.com' })));

  // 3. deliberate re-seed
  r = runSeed(uri, { NODE_ENV: 'development', SEED_CONFIRM: 'yes' });
  check('SEED_CONFIRM=yes allows a deliberate re-seed', r.status === 0 && !(await User.findOne({ email: 'real@example.com' })), r.stderr.slice(0, 200));

  // 4. production must never use the demo credentials
  r = runSeed(uri, { NODE_ENV: 'production', SEED_CONFIRM: 'yes' });
  check('production refuses to seed without admin credentials', r.status === 1 && /SEED_ADMIN_EMAIL/.test(r.stderr), r.stderr.slice(0, 200));
  r = runSeed(uri, { NODE_ENV: 'production', SEED_CONFIRM: 'yes', SEED_ADMIN_EMAIL: 'owner@shop.example', SEED_ADMIN_PASSWORD: 'short' });
  check('production refuses a short admin password', r.status === 1, r.stderr.slice(0, 200));

  // 5. production with explicit credentials
  r = runSeed(uri, { NODE_ENV: 'production', SEED_CONFIRM: 'yes', SEED_ADMIN_EMAIL: 'Owner@Shop.example', SEED_ADMIN_PASSWORD: 'a-long-owner-password' });
  const admins = await User.find({ isAdmin: true }).lean();
  check('production seeds only the admin the owner asked for', r.status === 0 && admins.length === 1 && admins[0].email === 'owner@shop.example', JSON.stringify(admins.map((a) => a.email)));
  check('the demo admin and demo customer do not exist in production', (await User.countDocuments({ email: { $in: ['admin@shop.com', 'user@shop.com'] } })) === 0);
  check('the owner can verify their password hash', await (await User.findOne({ email: 'owner@shop.example' })).matchPassword('a-long-owner-password'));

  for (const [s, n, x] of results) console.log(`${s}  ${n}${x && s === 'FAIL' ? '  — ' + x : ''}`);
  const bad = results.filter(([s]) => s === 'FAIL').length;
  console.log(`\n${results.length - bad}/${results.length} passed`);
  await mongoose.disconnect();
  await repl.stop();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('CRASH', e); process.exit(2); });
