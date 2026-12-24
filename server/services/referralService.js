/**
 * Referral programme ("Invite friends").
 *
 * How it works
 *  1. Every user owns a short referral code (for example "K7M2QX9D").
 *  2. A new customer can sign up with that code (register form, Google sign-in,
 *     or a shared link such as /register?ref=K7M2QX9D).
 *  3. When the new customer's FIRST order is delivered, both people receive
 *     REFERRAL_BONUS Nest Coins. Waiting for delivery (not just sign-up) stops
 *     people from farming coins with throw-away accounts.
 *
 * Safety rules enforced here
 *  - A code cannot be used on your own account.
 *  - The reward is paid at most once per referred customer. The "claim" is a
 *    single atomic database update, so two simultaneous deliveries cannot pay twice.
 *  - Failures never block order handling; callers treat the reward as best effort.
 */
const crypto = require('crypto');
const User = require('../models/User');
const { REFERRAL_BONUS } = require('../utils/constants');
const { creditCoins } = require('./coinService');

// No 0/O/1/I so a code read out over the phone cannot be mistaken.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// 8 random characters from a 32 letter alphabet: about 1.1 trillion combinations.
const makeCode = () => {
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
};

// Normalise what a person typed (spaces, lower case) into the stored format.
const cleanCode = (value) => String(value || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);

/**
 * Give a user a referral code if they do not have one yet. Accounts created
 * before the programme existed get theirs the first time they open the page.
 */
const ensureReferralCode = async (user) => {
  if (user.referralCode) return user.referralCode;
  // The unique index rejects the (very unlikely) duplicate, so retry a few times.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = makeCode();
    try {
      const updated = await User.findOneAndUpdate(
        { _id: user._id, referralCode: { $exists: false } },
        { $set: { referralCode: code } },
        { returnDocument: 'after' }
      );
      // Someone else (another request) may have set it first; read the winner.
      const fresh = updated || (await User.findById(user._id).select('referralCode'));
      if (fresh?.referralCode) {
        user.referralCode = fresh.referralCode;
        return fresh.referralCode;
      }
    } catch (error) {
      if (error.code !== 11000) throw error; // 11000 = duplicate key, try another code
    }
  }
  throw new Error('Could not create a referral code');
};

/**
 * Remember who referred a brand-new user. Silently ignores unknown codes and
 * self-referrals, because a typo must never stop someone from signing up.
 */
const attachReferrer = async (newUser, rawCode) => {
  const code = cleanCode(rawCode);
  if (!code || newUser.referredBy) return false;
  const referrer = await User.findOne({ referralCode: code }).select('_id email');
  if (!referrer || String(referrer._id) === String(newUser._id) || referrer.email === newUser.email) return false;
  newUser.referredBy = referrer._id;
  return true;
};

/**
 * Pay the referral bonus after a referred customer's order is delivered.
 * Safe to call after every delivery: only the first call per customer pays.
 */
const rewardReferral = async (refereeId, order) => {
  if (!(REFERRAL_BONUS > 0)) return false;
  // Atomic claim: succeeds only while the reward has not been paid yet.
  const referee = await User.findOneAndUpdate(
    { _id: refereeId, referredBy: { $ne: null }, referralRewardedAt: { $exists: false } },
    { $set: { referralRewardedAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (!referee) return false;
  await creditCoins(referee._id, REFERRAL_BONUS, 'BONUS', order, 'Referral bonus: welcome reward for your first order');
  await creditCoins(referee.referredBy, REFERRAL_BONUS, 'BONUS', order, 'Referral bonus: your friend received their first order');
  return true;
};

// Numbers shown on the "Invite friends" card.
const referralStats = async (user) => {
  const code = await ensureReferralCode(user);
  const [invited, rewarded] = await Promise.all([
    User.countDocuments({ referredBy: user._id }),
    User.countDocuments({ referredBy: user._id, referralRewardedAt: { $exists: true } }),
  ]);
  return { code, bonus: REFERRAL_BONUS, invited, rewarded, earned: rewarded * REFERRAL_BONUS };
};

module.exports = { ensureReferralCode, attachReferrer, rewardReferral, referralStats, cleanCode };
