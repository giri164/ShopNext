/**
 * One-time codes (OTP) for email verification, passwordless login and password reset.
 * A code is 6 digits, valid for OTP_TTL_MINUTES, allowed a few attempts, and can be
 * resent only after a short wait. Only an HMAC of the code is stored.
 */
const crypto = require('crypto');
const Otp = require('../models/Otp');
const { sendOtpEmail } = require('./emailService');

// Lifetime of a code in minutes (default 10).
const OTP_TTL_MINUTES = Number(process.env.OTP_TTL_MINUTES || 10);
// Wrong guesses allowed before the code is destroyed.
const OTP_MAX_ATTEMPTS = 5;
// Minimum wait between two codes for the same email and purpose.
const OTP_RESEND_SECONDS = 60;

// Secret used to hash codes; falls back to JWT_SECRET.
const secret = () => process.env.OTP_SECRET || process.env.JWT_SECRET || 'dev-otp-secret';
// HMAC of email + purpose + code, so a code cannot be reused for another purpose.
const hashCode = (email, purpose, code) => crypto.createHmac('sha256', secret()).update(`${email}|${purpose}|${code}`).digest('hex');

// Small local helper to build an error with an HTTP status.
const httpError = (status, message, details) => Object.assign(new Error(message), { statusCode: status, expose: true, details });

// Create and email a new code (429 when asked again too soon).
const issueOtp = async (email, purpose) => {
  const existing = await Otp.findOne({ email, purpose });
  if (existing) {
    const wait = Math.ceil((existing.lastSentAt.getTime() + OTP_RESEND_SECONDS * 1000 - Date.now()) / 1000);
    if (wait > 0) throw httpError(429, `Please wait ${wait}s before requesting a new code`, { retryAfter: wait });
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const now = new Date();
  await Otp.findOneAndUpdate(
    { email, purpose },
    { codeHash: hashCode(email, purpose, code), attempts: 0, expiresAt: new Date(now.getTime() + OTP_TTL_MINUTES * 60000), lastSentAt: now },
    { upsert: true, setDefaultsOnInsert: true }
  );
  try {
    await sendOtpEmail(email, purpose, code, OTP_TTL_MINUTES);
  } catch (error) {
    await Otp.deleteOne({ email, purpose });
    console.error(`OTP email failed for ${email}:`, error.code || error.name, error.message);
    if (error.statusCode) throw error;
    throw httpError(502, 'We could not send the email right now. Please try again.');
  }
  return { resendIn: OTP_RESEND_SECONDS, expiresInMinutes: OTP_TTL_MINUTES };
};

// Check a code the user typed. A correct code is deleted so it works only once.
const consumeOtp = async (email, purpose, code) => {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) throw httpError(400, 'Enter the 6-digit code');
  const otp = await Otp.findOne({ email, purpose });
  if (!otp || otp.expiresAt <= new Date()) throw httpError(400, 'This code has expired. Please request a new one.');
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    await Otp.deleteOne({ _id: otp._id });
    throw httpError(429, 'Too many wrong attempts. Please request a new code.');
  }
  const expected = Buffer.from(otp.codeHash, 'hex');
  const actual = Buffer.from(hashCode(email, purpose, code.trim()), 'hex');
  if (!crypto.timingSafeEqual(expected, actual)) {
    otp.attempts += 1;
    await otp.save();
    const left = OTP_MAX_ATTEMPTS - otp.attempts;
    throw httpError(400, left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Too many wrong attempts. Please request a new code.');
  }
  await Otp.deleteOne({ _id: otp._id });
  return true;
};

module.exports = { issueOtp, consumeOtp, OTP_TTL_MINUTES };
