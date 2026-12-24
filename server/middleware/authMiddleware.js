/**
 * Authentication middleware.
 *   protect         : requires a valid Bearer token; attaches the user as req.user.
 *   optionalProtect : same, but anonymous requests continue (guests).
 *   admin           : requires req.user.isAdmin; always placed after protect.
 */
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Verify the JWT, load the user, reject tokens whose version no longer matches (after a password change or 'sign out of all devices') and block suspended accounts.
const protect = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401);
    throw new Error('Not authorized, no token');
  }

  let decoded;
  try {
    decoded = jwt.verify(header.split(' ')[1], process.env.JWT_SECRET);
  } catch {
    res.status(401);
    throw new Error('Not authorized, invalid token');
  }

  const user = await User.findById(decoded.id).select('-password');
  if (!user) {
    res.status(401);
    throw new Error('Not authorized, user not found');
  }
  if ((decoded.tv || 0) !== (user.tokenVersion || 0)) {
    res.status(401);
    throw new Error('Session expired, please log in again');
  }

  if (user.blocked) {
    res.status(403);
    throw new Error('This account has been suspended. Please contact support.');
  }

  req.user = user;
  next();
};

// Like protect, but never fails: no or bad token simply means 'guest'.
const optionalProtect = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return next();
  try {
    const decoded = jwt.verify(header.split(' ')[1], process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    if (user && !user.blocked && (decoded.tv || 0) === (user.tokenVersion || 0)) req.user = user;
  } catch {
    req.user = undefined;
  }
  return next();
};

// Allow only administrators.
const admin = (req, res, next) => {
  if (req.user && req.user.isAdmin) return next();
  res.status(403);
  throw new Error('Admin access only');
};

module.exports = { protect, optionalProtect, admin };
