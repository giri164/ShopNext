/**
 * Subscriber: an email address signed up to the newsletter.
 */
const mongoose = require('mongoose');

const subscriberSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 254 },
  source: { type: String, trim: true, default: 'footer', maxlength: 40 },
}, { timestamps: true });

module.exports = mongoose.model('Subscriber', subscriberSchema);
