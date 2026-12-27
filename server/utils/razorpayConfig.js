const crypto = require('crypto');

const testEmails = (env) => (env.RAZORPAY_TEST_EMAILS || '')
  .split(',').map((email) => email.trim().toLowerCase()).filter(Boolean);

// Production must explicitly select test mode and provide a tester allowlist.
function razorpayMode(env = process.env) {
  const mode = (env.RAZORPAY_MODE || (env.NODE_ENV === 'production' ? 'live' : 'test')).trim().toLowerCase();
  if (!['test', 'live'].includes(mode)) return null;
  const id = (env.RAZORPAY_KEY_ID || '').trim();
  const secret = (env.RAZORPAY_KEY_SECRET || '').trim();
  if (!id.startsWith('rzp_' + mode + '_') || id.length <= ('rzp_' + mode + '_').length || !secret) return null;
  if (mode === 'test' && env.NODE_ENV === 'production' && !testEmails(env).length) return null;
  return mode;
}

function testAccountAllowed(user, env = process.env) {
  if (env.NODE_ENV !== 'production' && !testEmails(env).length) return true;
  return Boolean(user && user.emailVerified !== false && testEmails(env).includes(String(user.email || '').trim().toLowerCase()));
}

function validSignature(orderId, paymentId, signature, secret) {
  if (typeof orderId !== 'string' || typeof paymentId !== 'string' ||
      typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature) || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(orderId + '|' + paymentId).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

function capturedPaymentMatches(payment, orderId, paymentId, amount) {
  return Boolean(payment && payment.id === paymentId && payment.order_id === orderId &&
    payment.currency === 'INR' && payment.amount === amount && payment.status === 'captured');
}

module.exports = { razorpayMode, testAccountAllowed, validSignature, capturedPaymentMatches };
