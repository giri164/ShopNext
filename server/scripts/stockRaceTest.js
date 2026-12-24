/**
 * Stock race test for the limited-stock requirement: several shoppers try to buy
 * the last unit at the same moment. Exactly one must succeed and stock must end at 0.
 * Run against a seeded local server:  npm run race-test -- <product id>
 */
const BASE = process.env.API_URL || 'http://localhost:5000/api';
const productId = process.argv[2];
const USERS = 5;

const call = async (path, method, body, token) => {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
};

(async () => {
  if (!productId) {
    console.log('Usage: npm run race-test -- <productId>');
    process.exit(1);
  }

  const tokens = [];
  for (let i = 0; i < USERS; i++) {
    const email = `race_${Date.now()}_${i}@test.com`;
    const reg = await call('/auth/register', 'POST', { name: `Racer ${i}`, email, password: 'secret123' });
    if (reg.status !== 201) throw new Error(`Register failed: ${reg.data.message}`);
    const add = await call('/cart', 'POST', { productId, qty: 1 }, reg.data.token);
    if (add.status !== 200) throw new Error(`Add to cart failed: ${add.data.message}`);
    tokens.push(reg.data.token);
  }

  const address = { address: '1 Test Street', city: 'Hyderabad', postalCode: '500001', country: 'India' };
  const results = await Promise.all(
    tokens.map((token) => call('/orders', 'POST', { shippingAddress: address }, token))
  );

  results.forEach((r, i) =>
    console.log(`User ${i}: ${r.status} ${r.status === 201 ? 'ORDER PLACED ✅' : r.data.message}`)
  );
  const ok = results.filter((r) => r.status === 201).length;
  console.log(`\nSuccessful orders: ${ok} (expected: 1)`);

  await new Promise((resolve) => setTimeout(resolve, 1500));
  const product = await call(`/products/${productId}`, 'GET');
  console.log(`Stock now: ${product.data.stock} (expected: 0, never negative)`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
