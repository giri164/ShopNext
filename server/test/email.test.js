const test = require('node:test');
const assert = require('node:assert/strict');
const { isEmailConfigured, sendMail, sendOtpEmail, sendOrderEmail } = require('../services/emailService');

function withBrevo(t) {
  const previous = { ...process.env };
  Object.assign(process.env, {
    NODE_ENV: 'production',
    EMAIL_PROVIDER: 'brevo',
    BREVO_API_KEY: 'mock-key-not-real',
    BREVO_SENDER_EMAIL: 'sender@example.com',
  });
  t.after(() => {
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
  });
}

test('Brevo requires both credentials even if old SMTP settings exist', t => {
  withBrevo(t);
  assert.equal(isEmailConfigured(), true);
  delete process.env.BREVO_API_KEY;
  Object.assign(process.env, { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'user', SMTP_PASS: 'example' });
  assert.equal(isEmailConfigured(), false);
  process.env.EMAIL_PROVIDER = 'smtp';
  assert.equal(isEmailConfigured(), true);
});

test('all existing OTP purposes go through the HTTPS provider', async t => {
  withBrevo(t);
  const fakeFetch = t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers['api-key'], 'mock-key-not-real');
    assert.equal(request.redirect, 'error');
    const payload = JSON.parse(request.body);
    assert.deepEqual(payload.sender, { name: 'ShopNest', email: 'sender@example.com' });
    assert.deepEqual(payload.to, [{ email: 'customer@example.com' }]);
    assert.match(payload.htmlContent, /123456/);
    assert.match(payload.subject, /ShopNest/);
    return new Response(JSON.stringify({ messageId: 'mock-message' }), { status: 201 });
  });
  for (const purpose of ['verify', 'login', 'reset']) {
    assert.deepEqual(await sendOtpEmail('customer@example.com', purpose, '123456', 10), { messageId: 'mock-message' });
  }
  assert.equal(fakeFetch.mock.callCount(), 3);
});

test('order messages preserve their existing content and escape names', async t => {
  withBrevo(t);
  t.mock.method(globalThis, 'fetch', async (_, request) => {
    const body = JSON.parse(request.body);
    assert.match(body.subject, /Order placed/);
    assert.match(body.htmlContent, /&lt;Test&gt;/);
    assert.match(body.htmlContent, /Sample item/);
    return new Response(JSON.stringify({ messageId: 'mock-order' }), { status: 201 });
  });
  await sendOrderEmail('customer@example.com', '<Test>', {
    _id: 'order12345678', items: [{ name: 'Sample item', qty: 2, price: 100 }], totalPrice: 200,
    payment: { method: 'COD' }, shippingAddress: { address: 'Example', city: 'Test', postalCode: '123456' },
  }, 'Order placed');
});

test('provider HTTP errors do not reveal response bodies or secrets', async t => {
  withBrevo(t);
  t.mock.method(globalThis, 'fetch', async () => new Response('private response', { status: 401 }));
  await assert.rejects(sendMail({ to: 'customer@example.com', subject: 'test', text: 'test' }), /^Error: Brevo email request failed \(HTTP 401\)$/);
});

test('network failures report a safe error', async t => {
  withBrevo(t);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('private network details'); });
  await assert.rejects(sendMail({ to: 'customer@example.com', subject: 'test', text: 'test' }), /^Error: Brevo email request failed or timed out$/);
});

test('missing Brevo settings fail closed in production without sending', async t => {
  withBrevo(t);
  delete process.env.BREVO_SENDER_EMAIL;
  const fakeFetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected call'); });
  await assert.rejects(sendMail({ to: 'customer@example.com', subject: 'test', text: 'test' }), { statusCode: 503 });
  assert.equal(fakeFetch.mock.callCount(), 0);
});
