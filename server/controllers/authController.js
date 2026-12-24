/**
 * Authentication controller.
 *
 * Supported ways to get a session (JWT):
 *  1. Register with email + password, then confirm the email with a 6-digit code.
 *  2. Log in with email + password.
 *  3. Log in with an emailed one-time code (no password needed).
 *  4. Continue with Google (verified ID token, see services/googleAuthService.js).
 *  5. Reset a forgotten password with an emailed code.
 *
 * Every successful path ends in `session(user)`, so blocked-account checks, the
 * login timestamp and the token format live in exactly one place.
 */
const crypto = require('crypto');
const User = require('../models/User');
const generateToken = require('../utils/generateToken');
const { issueOtp, consumeOtp } = require('../services/otpService');
const googleAuth = require('../services/googleAuthService');
const { attachReferrer } = require('../services/referralService');
const { httpError, normalizeEmail, checkPassword, checkName, normalizePhone } = require('../utils/validation');

// After this many wrong passwords in a row the account is locked for LOCK_MINUTES.
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

// The fields the browser is allowed to see. Never add the password hash here.
const publicUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || '',
  isAdmin: user.isAdmin,
  emailVerified: user.emailVerified !== false,
  avatar: user.avatar || '',
  googleLinked: Boolean(user.googleId),
  // False for Google-created accounts until the person picks a password.
  hasPassword: user.passwordSet !== false,
  createdAt: user.createdAt,
});

// A random value nobody knows. Used as the password of Google-created accounts.
const randomSecret = () => crypto.randomBytes(24).toString('hex');

/**
 * Finish a successful sign-in: reject suspended accounts, reset the failed-login
 * counter, remember the time and hand back the profile plus a fresh token.
 */
const session = async (user) => {
  if (user.blocked) throw httpError(403, 'This account has been suspended. Please contact support.');
  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  user.lastLoginAt = new Date();
  await user.save();
  return { ...publicUser(user), token: generateToken(user._id, user.tokenVersion) };
};

/**
 * POST /api/auth/register
 * Creates (or refreshes) an unverified account and emails a 6-digit code.
 * `referralCode` is optional; an unknown code is ignored so a typo never blocks sign-up.
 */
const register = async (req, res) => {
  const { name, email, password, phone, referralCode } = req.body || {};
  const cleanName = checkName(name);
  const cleanEmail = normalizeEmail(email);
  checkPassword(password);
  const cleanPhone = normalizePhone(phone);

  const existing = await User.findOne({ email: cleanEmail });
  if (existing && !existing.needsVerification()) throw httpError(409, 'An account with this email already exists. Please log in.');

  if (existing) {
    // Registering again before verifying simply replaces the pending details.
    existing.name = cleanName;
    existing.password = password;
    existing.phone = cleanPhone;
    await existing.save();
  } else {
    const created = new User({ name: cleanName, email: cleanEmail, password, phone: cleanPhone, emailVerified: false });
    await attachReferrer(created, referralCode);
    await created.save();
  }

  // A 429 here only means "a code was sent a moment ago", which is fine to repeat back.
  const otp = await issueOtp(cleanEmail, 'verify').catch((error) => {
    if (error.statusCode === 429) return { resendIn: error.details?.retryAfter || 60 };
    throw error;
  });
  res.status(201).json({ email: cleanEmail, needsVerification: true, ...otp, message: 'We sent a 6-digit code to your email.' });
};

/** POST /api/auth/verify-email: confirm the emailed code and sign the user in. */
const verifyEmail = async (req, res) => {
  const email = normalizeEmail((req.body || {}).email);
  const user = await User.findOne({ email });
  if (!user) throw httpError(400, 'This code has expired. Please request a new one.');
  if (!user.needsVerification()) throw httpError(400, 'This email is already verified. Please log in.');
  await consumeOtp(email, 'verify', (req.body || {}).code);
  user.emailVerified = true;
  res.json(await session(user));
};

/**
 * POST /api/auth/resend-otp
 * Sends a new code. The answer is the same whether or not the account exists,
 * so the endpoint cannot be used to discover who has an account.
 */
const resendOtp = async (req, res) => {
  const { email, purpose } = req.body || {};
  const cleanEmail = normalizeEmail(email);
  if (!['verify', 'login', 'reset'].includes(purpose)) throw httpError(400, 'Unknown code type');
  const user = await User.findOne({ email: cleanEmail });
  const allowed = user && (purpose === 'verify' ? user.needsVerification() : !user.needsVerification());
  if (!allowed) return res.json({ message: 'If an account exists, a new code has been sent.', resendIn: 60 });
  const otp = await issueOtp(cleanEmail, purpose);
  res.json({ message: 'A new code has been sent to your email.', ...otp });
};

/** POST /api/auth/login: email + password, with lock-out after repeated failures. */
const login = async (req, res) => {
  const { email, password } = req.body || {};
  // bcrypt ignores everything after 72 bytes, so longer input is rejected outright.
  if (!email || !password || typeof password !== 'string' || password.length > 72) {
    throw httpError(400, 'Email and password are required');
  }
  const cleanEmail = normalizeEmail(email);
  const user = await User.findOne({ email: cleanEmail });
  if (!user) throw httpError(401, 'Incorrect email or password');

  if (user.isLocked()) {
    const minutes = Math.ceil((user.lockUntil - Date.now()) / 60000);
    throw httpError(423, `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'} or reset your password.`, { locked: true });
  }

  // A Google-created account has no password the person knows; point them to the right door.
  if (user.passwordSet === false) {
    throw httpError(400, 'This account signs in with Google. Use "Continue with Google", or choose "Forgot password" to set a password.', { useGoogle: true });
  }

  if (!(await user.matchPassword(password))) {
    user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
    if (user.failedLoginAttempts >= MAX_FAILED_LOGINS) {
      user.failedLoginAttempts = 0;
      user.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60000);
      await user.save();
      throw httpError(423, `Too many failed attempts. Your account is locked for ${LOCK_MINUTES} minutes.`, { locked: true });
    }
    await user.save();
    const left = MAX_FAILED_LOGINS - user.failedLoginAttempts;
    throw httpError(401, `Incorrect email or password. ${left} attempt${left === 1 ? '' : 's'} left.`);
  }

  // Right password but the email was never confirmed: send a new code and ask for it.
  if (user.needsVerification()) {
    const otp = await issueOtp(cleanEmail, 'verify').catch(() => ({ resendIn: 60 }));
    throw httpError(403, 'Please verify your email first. We sent you a new code.', { needsVerification: true, email: cleanEmail, ...otp });
  }

  res.json(await session(user));
};

/** POST /api/auth/login-otp: email a one-time login code (passwordless sign-in). */
const requestLoginOtp = async (req, res) => {
  const email = normalizeEmail((req.body || {}).email);
  const user = await User.findOne({ email });
  if (!user || user.needsVerification() || user.isLocked()) {
    return res.json({
      message: 'No eligible ShopNest account exists for this email.',
      accountExists: Boolean(user),
      resendIn: 60,
    });
  }
  const otp = await issueOtp(email, 'login');
  res.json({ message: 'We sent a login code to your email.', ...otp });
};

/** POST /api/auth/login-otp/verify: exchange the emailed code for a session. */
const verifyLoginOtp = async (req, res) => {
  const email = normalizeEmail((req.body || {}).email);
  await consumeOtp(email, 'login', (req.body || {}).code);
  const user = await User.findOne({ email });
  if (!user) throw httpError(400, 'This code has expired. Please request a new one.');
  res.json(await session(user));
};

/**
 * POST /api/auth/google
 * Body: { credential, referralCode? }  where `credential` is the Google ID token.
 *
 * Decision table
 *  - Google id already known          -> sign that user in.
 *  - Email matches an existing account -> link Google to it, then sign in.
 *      (safe: Google has verified the person owns that email address)
 *  - Otherwise                         -> create a new, already verified account.
 */
const googleLogin = async (req, res) => {
  const { credential, referralCode } = req.body || {};
  const profile = await googleAuth.verifyGoogleIdToken(credential);

  const findUser = async () =>
    (await User.findOne({ googleId: profile.googleId })) || (await User.findOne({ email: profile.email }));

  let user = await findUser();

  if (user) {
    if (!user.googleId) {
      // Link Google to the existing account.
      if (user.needsVerification()) {
        // The password on a never-verified account was typed by whoever registered first
        // and nobody proved they own the inbox. Replace it, and invalidate old sessions,
        // so a squatter cannot keep access after the real owner signs in with Google.
        user.password = randomSecret();
        user.passwordSet = false;
        user.tokenVersion = (user.tokenVersion || 0) + 1;
      }
      user.googleId = profile.googleId;
      user.emailVerified = true;
    }
  } else {
    // First visit: create the account. Name and picture come from Google.
    user = new User({
      name: profile.name.slice(0, 100),
      email: profile.email,
      password: randomSecret(),
      passwordSet: false,
      authProvider: 'google',
      emailVerified: true,
      googleId: profile.googleId,
    });
    await attachReferrer(user, referralCode);
  }

  // Keep the picture fresh; people change it on their Google profile.
  if (profile.avatar) user.avatar = profile.avatar;

  try {
    return res.json(await session(user));
  } catch (error) {
    // Two tabs signing in for the first time can both try to create the account.
    // The unique index stops the second one; just sign in the account that won.
    if (error.code === 11000) {
      const winner = await findUser();
      if (winner) return res.json(await session(winner));
    }
    throw error;
  }
};

/** POST /api/auth/forgot-password: always answers the same, to hide which emails exist. */
const forgotPassword = async (req, res) => {
  const email = normalizeEmail((req.body || {}).email);
  const user = await User.findOne({ email });
  if (user) {
    try {
      await issueOtp(email, 'reset');
    } catch (error) {
      // "Too soon" is not an error worth showing; anything else is.
      if (error.statusCode !== 429) throw error;
    }
  }
  res.json({ message: 'If an account exists for this email, we sent a reset code.', resendIn: 60 });
};

/** POST /api/auth/reset-password: new password + code. Signs out every other device. */
const resetPassword = async (req, res) => {
  const { email, code, password } = req.body || {};
  const cleanEmail = normalizeEmail(email);
  checkPassword(password);
  await consumeOtp(cleanEmail, 'reset', code);
  const user = await User.findOne({ email: cleanEmail });
  if (!user) throw httpError(400, 'This code has expired. Please request a new one.');
  user.password = password;
  user.passwordSet = true; // a Google-created account now has a real password too
  user.emailVerified = true;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  res.json(await session(user));
};

/** GET /api/auth/me: the signed-in user's profile (used to refresh the browser copy). */
const getMe = (req, res) => {
  res.json(publicUser(req.user));
};

module.exports = {
  register, verifyEmail, resendOtp, login, requestLoginOtp, verifyLoginOtp, googleLogin,
  forgotPassword, resetPassword, getMe, publicUser, session,
};
