/**
 * RecentView: the last products a signed-in user looked at.
 */
const mongoose = require('mongoose');

const recentViewSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  products: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
}, { timestamps: true });

module.exports = mongoose.model('RecentView', recentViewSchema);
