/**
 * Message: a note sent through the Contact us form, shown in the admin inbox.
 */
const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  subject: { type: String, trim: true, default: '', maxlength: 150 },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  read: { type: Boolean, default: false },
}, { timestamps: true });

messageSchema.index({ read: 1, createdAt: -1 });

module.exports = mongoose.model('Message', messageSchema);
