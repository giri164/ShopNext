/**
 * Create the login token (JWT). It carries the user id and tokenVersion; bumping
 * the user's tokenVersion makes all earlier tokens invalid. Lifetime: JWT_EXPIRES_IN, default 7 days.
 */
const jwt = require('jsonwebtoken');

// Sign a token for a user id and token version.
const generateToken = (id, tokenVersion = 0) =>
  jwt.sign({ id, tv: tokenVersion }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

module.exports = generateToken;
