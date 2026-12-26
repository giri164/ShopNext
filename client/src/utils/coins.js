/**
 * Nest Coins maths for demo mode (the real server uses services/coinService.js with the same rules).
 */
export function maxRedeemable({ balance = 0, itemsPrice = 0, discount = 0 }, rules = { maxRedeemPct: 0.2 }) {
  const cap = Math.floor(Math.max(0, itemsPrice - discount) * rules.maxRedeemPct);
  return Math.max(0, Math.min(Math.floor(balance), cap));
}

export function earnFor({ itemsPrice = 0, discount = 0, coinDiscount = 0 }, rules = { earnRate: 0.02 }) {
  return Math.floor(Math.max(0, itemsPrice - discount - coinDiscount) * rules.earnRate);
}
