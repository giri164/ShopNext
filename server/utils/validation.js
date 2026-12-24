/**
 * Input validation helpers that throw 400 errors with human-friendly messages.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Build an Error carrying an HTTP status that the error middleware will send as is.
const httpError = (status, message, details) => Object.assign(new Error(message), { statusCode: status, expose: true, details });

// Check an email address and return it trimmed and lower case.
const normalizeEmail = (email) => {
  if (typeof email !== 'string' || email.trim().length > 254 || !EMAIL_RE.test(email.trim())) {
    throw httpError(400, 'Enter a valid email address');
  }
  return email.trim().toLowerCase();
};

// 8 to 72 characters (bcrypt only reads 72) with at least one letter and one number.
const checkPassword = (password) => {
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    throw httpError(400, 'Password must be 8 to 72 characters long');
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw httpError(400, 'Password must include at least one letter and one number');
  }
  return password;
};

// 2 to 100 characters.
const checkName = (name) => {
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
    throw httpError(400, 'Name must be between 2 and 100 characters');
  }
  return name.trim();
};

// Indian mobile numbers: accepts +91 / 0 prefixes and returns 10 digits.
const normalizePhone = (phone, { required = false } = {}) => {
  if (phone === undefined || phone === null || phone === '') {
    if (required) throw httpError(400, 'Mobile number is required');
    return '';
  }
  if (typeof phone !== 'string') throw httpError(400, 'Enter a valid mobile number');
  let digits = phone.replace(/[\s()-]/g, '');
  if (/^(\+?91|0)\d{10}$/.test(digits)) digits = digits.slice(-10);
  if (!/^[6-9]\d{9}$/.test(digits)) throw httpError(400, 'Enter a valid 10-digit Indian mobile number');
  return digits;
};

// A six-digit PIN code that does not start with 0.
const checkPincode = (pin) => {
  if (typeof pin !== 'string' || !/^[1-9]\d{5}$/.test(pin.trim())) throw httpError(400, 'Enter a valid 6-digit PIN code');
  return pin.trim();
};

module.exports = { httpError, normalizeEmail, checkPassword, checkName, normalizePhone, checkPincode };
