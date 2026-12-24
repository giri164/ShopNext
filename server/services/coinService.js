/**
 * Nest Coins: the loyalty currency. 1 coin is worth 1 rupee.
 *   earn   : COIN_EARN_RATE of the amount paid, credited when an order is delivered.
 *   redeem : up to COIN_MAX_REDEEM_PCT of an order can be paid with coins.
 * Every movement is written to the user's ledger (last 50 kept). Debits use a
 * conditional update (coins >= amount) so a balance can never go negative, even
 * when two orders are placed at the same time.
 */
const User = require('../models/User');
const { COIN_VALUE, COIN_EARN_RATE, COIN_MAX_REDEEM_PCT } = require('../utils/constants');

// How many ledger entries are kept on the user document.
const LEDGER_LIMIT = 50;

// The most coins this order may use: the smaller of the balance and the allowed share of the order.
const maxRedeemable = ({ balance = 0, itemsPrice = 0, discount = 0 }) => {
  const cap = Math.floor(Math.max(0, itemsPrice - discount) * COIN_MAX_REDEEM_PCT);
  return Math.max(0, Math.min(Math.floor(balance), cap));
};

// Coins an order earns, based on what the customer actually paid (after discounts and coins).
const earnFor = ({ itemsPrice = 0, discountPrice = 0, coinDiscount = 0 }) =>
  Math.floor(Math.max(0, itemsPrice - discountPrice - coinDiscount) * COIN_EARN_RATE);

// Build one ledger line.
const ledgerEntry = (type, amount, order, note) => ({
  type,
  amount,
  orderNo: order?.orderNo || '',
  note: note || '',
  at: new Date(),
});

// Mongo update operator that appends a ledger line and keeps only the newest ones.
const ledgerPush = (entry) => ({ $each: [entry], $slice: -LEDGER_LIMIT });

// Add coins to a user and record why. Pass a session to take part in a transaction.
const creditCoins = (userId, amount, type, order, note, session) => {
  if (!(amount > 0)) return null;
  return User.updateOne(
    { _id: userId },
    { $inc: { coins: amount }, $push: { coinLedger: ledgerPush(ledgerEntry(type, amount, order, note)) } },
    { session }
  );
};

// Remove coins only if the balance covers it; returns null when it does not.
const debitCoins = (userId, amount, type, orderNo, note, session) =>
  User.findOneAndUpdate(
    { _id: userId, coins: { $gte: amount } },
    { $inc: { coins: -amount }, $push: { coinLedger: ledgerPush(ledgerEntry(type, -amount, { orderNo }, note)) } },
    { returnDocument: 'after', session }
  );

// Take back coins earned on an order that was returned, never below zero.
const reverseCoins = async (userId, amount, order, note, session) => {
  if (!(amount > 0)) return 0;
  const owner = await User.findById(userId).select('coins').session(session || null);
  const take = Math.min(amount, Math.max(0, Math.floor(owner?.coins || 0)));
  if (take <= 0) return 0;
  await User.updateOne(
    { _id: userId },
    { $inc: { coins: -take }, $push: { coinLedger: ledgerPush(ledgerEntry('REVERSAL', -take, order, note)) } },
    { session }
  );
  return take;
};

module.exports = {
  COIN_VALUE, COIN_EARN_RATE, COIN_MAX_REDEEM_PCT, maxRedeemable, earnFor, creditCoins, debitCoins, reverseCoins,
};
