/**
 * One-time code for verifying an email, logging in or resetting a password.
 * Only a hash of the code is stored. A TTL index deletes expired rows by itself.
 */
const mongoose = require('mongoose');

const OTP_PURPOSES = ['verify', 'login', 'reset'];

const otpSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    purpose: { type: String, required: true, enum: OTP_PURPOSES },
    // Hash of the 6-digit code, never the code itself.
    codeHash: { type: String, required: true },
    // Wrong guesses so far; too many invalidates the code.
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    lastSentAt: { type: Date, required: true },
  },
  { timestamps: true }
);

// One live code per email and purpose.
otpSchema.index({ email: 1, purpose: 1 }, { unique: true });
// MongoDB removes the document when expiresAt passes (TTL index).
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Otp', otpSchema);
module.exports.OTP_PURPOSES = OTP_PURPOSES;
