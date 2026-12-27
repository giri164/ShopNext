const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { razorpayMode, testAccountAllowed, validSignature, capturedPaymentMatches } = require('../utils/razorpayConfig');

const testEnv = { NODE_ENV: 'production', RAZORPAY_MODE: 'test', RAZORPAY_KEY_ID: 'rzp_test_example', RAZORPAY_KEY_SECRET: 'fake-secret', RAZORPAY_TEST_EMAILS: 'tester@example.com' };

test('production test keys require explicit mode and an email allowlist', () => {
  assert.equal(razorpayMode(testEnv), 'test');
  assert.equal(razorpayMode({ ...testEnv, RAZORPAY_MODE: '' }), null);
  assert.equal(razorpayMode({ ...testEnv, RAZORPAY_TEST_EMAILS: '' }), null);
});
test('mismatched, missing or invalid mode credentials fail closed', () => {
  assert.equal(razorpayMode({ ...testEnv, RAZORPAY_KEY_ID: 'rzp_live_example' }), null);
  assert.equal(razorpayMode({ ...testEnv, RAZORPAY_KEY_SECRET: '' }), null);
  assert.equal(razorpayMode({ ...testEnv, RAZORPAY_MODE: 'invalid' }), null);
  assert.equal(razorpayMode({ ...testEnv, RAZORPAY_KEY_ID: 'rzp_test_' }), null);
});
test('only an allowlisted verified test account can pay', () => {
  assert.equal(testAccountAllowed({ email: 'TESTER@example.com', emailVerified: true }, testEnv), true);
  assert.equal(testAccountAllowed({ email: 'other@example.com', emailVerified: true }, testEnv), false);
  assert.equal(testAccountAllowed({ email: 'tester@example.com', emailVerified: false }, testEnv), false);
});
test('existing production live keys are accepted, never substituted for test keys', () => {
  const env = { ...testEnv, RAZORPAY_MODE: '', RAZORPAY_KEY_ID: 'rzp_live_example' };
  assert.equal(razorpayMode(env), 'live');
});
test('only a valid HMAC signature for the stored order and payment is accepted', () => {
  const sig = crypto.createHmac('sha256', 'fake-secret').update('order_1|pay_1').digest('hex');
  assert.equal(validSignature('order_1', 'pay_1', sig, 'fake-secret'), true);
  assert.equal(validSignature('order_2', 'pay_1', sig, 'fake-secret'), false);
  assert.equal(validSignature('order_1', 'pay_1', 'f'.repeat(64), 'fake-secret'), false);
  assert.equal(validSignature('order_1', 'pay_1', {}, 'fake-secret'), false);
});
test('captured payments must match gateway order, ID, amount and currency', () => {
  const payment = { id: 'pay_1', order_id: 'order_1', amount: 99900, currency: 'INR', status: 'captured' };
  assert.equal(capturedPaymentMatches(payment, 'order_1', 'pay_1', 99900), true);
  assert.equal(capturedPaymentMatches({...payment, status:'authorized'}, 'order_1', 'pay_1', 99900), false);
  assert.equal(capturedPaymentMatches(payment, 'order_1', 'pay_1', 100), false);
  assert.equal(capturedPaymentMatches(payment, 'order_2', 'pay_1', 99900), false);
  assert.equal(capturedPaymentMatches({...payment, currency:'USD'}, 'order_1', 'pay_1', 99900), false);
});
