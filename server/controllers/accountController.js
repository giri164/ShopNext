/**
 * Account controller: profile, password change, sign out of all devices,
 * address book, Nest Coins history and the referral card.
 * Every route here is behind the `protect` middleware, so req.user is the signed-in customer.
 */
const User = require('../models/User');
const generateToken = require('../utils/generateToken');
const { publicUser } = require('./authController');
const { httpError, checkName, checkPassword, normalizePhone, checkPincode } = require('../utils/validation');
const { referralStats } = require('../services/referralService');

// An address book is capped so one account cannot grow without limit.
const MAX_ADDRESSES = 10;

// Validate and tidy an address from the request body. Throws a 400 with a clear message for the first bad field.
const cleanAddress = (body = {}) => {
  const text = (value, label, max, required = true) => {
    if (value === undefined || value === null || value === '') {
      if (required) throw httpError(400, `${label} is required`);
      return '';
    }
    if (typeof value !== 'string' || value.trim().length > max) throw httpError(400, `${label} is too long`);
    if (required && !value.trim()) throw httpError(400, `${label} is required`);
    return value.trim();
  };
  return {
    label: text(body.label, 'Label', 30, false) || 'Home',
    fullName: text(body.fullName, 'Full name', 100),
    phone: normalizePhone(body.phone, { required: true }),
    address: text(body.address, 'Address', 300),
    landmark: text(body.landmark, 'Landmark', 120, false),
    city: text(body.city, 'City', 80),
    state: text(body.state, 'State', 80, false),
    postalCode: checkPincode(body.postalCode),
    country: 'India',
    isDefault: body.isDefault === true,
  };
};

// Fetch a fresh copy of the signed-in user (req.user omits the password hash).
const loadUser = async (req) => {
  const user = await User.findById(req.user._id);
  if (!user) throw httpError(404, 'Account not found');
  return user;
};

// PUT /api/account/profile: change name and mobile number.
const updateProfile = async (req, res) => {
  const user = await loadUser(req);
  const { name, phone } = req.body || {};
  if (name !== undefined) user.name = checkName(name);
  if (phone !== undefined) user.phone = normalizePhone(phone);
  await user.save();
  res.json(publicUser(user));
};

// PUT /api/account/password: needs the current password; bumps tokenVersion so every other device is signed out, and returns a new token for this one.
const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || !currentPassword) throw httpError(400, 'Enter your current password');
  checkPassword(newPassword);
  const user = await loadUser(req);
  if (!(await user.matchPassword(currentPassword))) throw httpError(400, 'Current password is incorrect');
  if (await user.matchPassword(newPassword)) throw httpError(400, 'New password must be different from the current one');
  user.password = newPassword;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  res.json({ ...publicUser(user), token: generateToken(user._id, user.tokenVersion), message: 'Password changed. Other devices have been signed out.' });
};

// POST /api/account/logout-all: invalidates every issued token by bumping tokenVersion.
const logoutAll = async (req, res) => {
  const user = await loadUser(req);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  res.json({ message: 'Signed out from all devices' });
};

// Default address first, so the checkout preselects it.
const sortAddresses = (addresses) => [...addresses].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

// GET /api/account/addresses
const listAddresses = async (req, res) => {
  const user = await loadUser(req);
  res.json({ addresses: sortAddresses(user.addresses) });
};

// POST /api/account/addresses: the first address becomes the default automatically.
const addAddress = async (req, res) => {
  const user = await loadUser(req);
  if (user.addresses.length >= MAX_ADDRESSES) throw httpError(400, `You can save up to ${MAX_ADDRESSES} addresses`);
  const address = cleanAddress(req.body);
  if (address.isDefault || user.addresses.length === 0) {
    user.addresses.forEach((a) => { a.isDefault = false; });
    address.isDefault = true;
  }
  user.addresses.push(address);
  await user.save();
  res.status(201).json({ addresses: sortAddresses(user.addresses) });
};

// PUT /api/account/addresses/:addressId
const updateAddress = async (req, res) => {
  const user = await loadUser(req);
  const existing = user.addresses.id(req.params.addressId);
  if (!existing) throw httpError(404, 'Address not found');
  const next = cleanAddress(req.body);
  const makeDefault = next.isDefault;
  Object.assign(existing, { ...next, isDefault: existing.isDefault || makeDefault });
  if (makeDefault) user.addresses.forEach((a) => { a.isDefault = a._id.equals(existing._id); });
  await user.save();
  res.json({ addresses: sortAddresses(user.addresses) });
};

// DELETE /api/account/addresses/:addressId: if the default is removed, the next address takes over.
const deleteAddress = async (req, res) => {
  const user = await loadUser(req);
  const existing = user.addresses.id(req.params.addressId);
  if (!existing) throw httpError(404, 'Address not found');
  const wasDefault = existing.isDefault;
  existing.deleteOne();
  if (wasDefault && user.addresses.length) user.addresses[0].isDefault = true;
  await user.save();
  res.json({ addresses: sortAddresses(user.addresses) });
};

// GET /api/account/coins: balance plus the recent ledger (newest first).
const getCoins = async (req, res) => {
  const owner = await User.findById(req.user._id).select('coins coinLedger').lean();
  res.json({
    coins: Math.max(0, Math.floor(owner?.coins || 0)),
    ledger: [...(owner?.coinLedger || [])].reverse().slice(0, 30),
  });
};

/**
 * GET /api/account/referral
 * The signed-in user's invite code and how many friends joined / were rewarded.
 */
const getReferral = async (req, res) => {
  res.json(await referralStats(req.user));
};

module.exports = { getCoins, getReferral, updateProfile, changePassword, logoutAll, listAddresses, addAddress, updateAddress, deleteAddress };
