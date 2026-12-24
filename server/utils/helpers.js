/**
 * Small shared helpers.
 */
const round2 = (n) => Math.round(n * 100) / 100;

// Escape user text so it can be used safely inside a regular expression.
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Read ?page and ?limit, clamp them to safe values and compute the skip.
const parsePagination = (query, defaultLimit = 12, maxLimit = 50) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit };
};

module.exports = { round2, escapeRegex, parsePagination };
