/**
 * Input sanitiser against NoSQL injection.
 * Mongo treats keys that start with $ (or contain a dot) as operators, so a body
 * such as { email: { $ne: null } } could change a query. These keys, and prototype
 * pollution keys, are dropped from every request body before any controller runs.
 */
const clean = (value, depth = 0) => {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => clean(item, depth + 1));
  const out = {};
  for (const [key, inner] of Object.entries(value)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    out[key] = clean(inner, depth + 1);
  }
  return out;
};

// Express middleware: clean the body and drop non-string route params.
const sanitize = (req, res, next) => {
  if (req.body && typeof req.body === 'object') req.body = clean(req.body);
  if (req.params && typeof req.params === 'object') {
    for (const key of Object.keys(req.params)) {
      if (typeof req.params[key] !== 'string') delete req.params[key];
    }
  }
  next();
};

module.exports = sanitize;
