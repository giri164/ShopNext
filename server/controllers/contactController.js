/**
 * Public forms: the Contact us message and the newsletter sign-up.
 * Both are rate limited in routes/publicRoutes.js and validated here.
 */
const Message = require('../models/Message');
const Subscriber = require('../models/Subscriber');
const { normalizeEmail, checkName, httpError } = require('../utils/validation');

// POST /api/contact: validate the name, email and message (10 to 2000 characters) and store it for the admin inbox.
const submitContact = async (req, res) => {
  const body = req.body || {};
  const name = checkName(body.name);
  const email = normalizeEmail(body.email);
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 150) : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (message.length < 10) throw httpError(400, 'Please write a short message (at least 10 characters)');
  if (message.length > 2000) throw httpError(400, 'Your message is too long (2000 characters maximum)');
  await Message.create({ name, email, subject, message });
  res.status(201).json({ message: 'Thanks for writing in. We will get back to you within one working day.' });
};

// POST /api/newsletter: add an email address; signing up twice is not an error.
const subscribe = async (req, res) => {
  const email = normalizeEmail((req.body || {}).email);
  const source = typeof req.body?.source === 'string' ? req.body.source.trim().slice(0, 40) : 'footer';
  const result = await Subscriber.updateOne({ email }, { $setOnInsert: { email, source: source || 'footer' } }, { upsert: true });
  const created = result.upsertedCount > 0;
  res.status(created ? 201 : 200).json({
    alreadySubscribed: !created,
    message: created ? 'You are subscribed. Watch your inbox for offers.' : 'You are already on the list. Thank you!',
  });
};

module.exports = { submitContact, subscribe };
