/**
 * User model: customers and administrators share one collection, and `isAdmin`
 * decides what an account may do.
 *
 * Sub-documents
 *  - addresses  : the saved address book (several per user, one can be the default)
 *  - coinLedger : the last Nest Coins movements, shown on the Account > Nest Coins tab
 */
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// One delivery address in the address book.
const addressSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, default: 'Home', maxlength: 30 },
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, required: true, trim: true, maxlength: 15 },
    address: { type: String, required: true, trim: true, maxlength: 300 },
    landmark: { type: String, trim: true, default: '', maxlength: 120 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    state: { type: String, trim: true, default: '', maxlength: 80 },
    postalCode: { type: String, required: true, trim: true, maxlength: 12 },
    country: { type: String, trim: true, default: 'India', maxlength: 60 },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: false }
);

// One line of the Nest Coins history. `amount` is positive when coins are added.
const coinEntrySchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['EARN', 'REDEEM', 'REFUND', 'REVERSAL', 'BONUS'], required: true },
    amount: { type: Number, required: true },
    orderNo: { type: String, default: '' },
    note: { type: String, default: '', maxlength: 120 },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Always stored as a bcrypt hash (see the pre-save hook below). Google-only
    // accounts get a random, never-shown password so the field can stay required.
    password: { type: String, required: true, minlength: 6 },
    phone: { type: String, trim: true, default: '' },
    isAdmin: { type: Boolean, default: false },
    blocked: { type: Boolean, default: false },
    // `undefined` on very old accounts means "verified"; only an explicit false needs a code.
    emailVerified: { type: Boolean },

    // --- Sign-in methods -------------------------------------------------
    // Google's permanent id for the person (the token "sub" claim). Sparse so the
    // many users without Google do not collide on the unique index.
    googleId: { type: String, unique: true, sparse: true },
    // Profile picture URL supplied by Google (https only, shown in the header).
    avatar: { type: String, default: '', maxlength: 500 },
    // How the account was first created; informational, used by the Account page.
    authProvider: { type: String, enum: ['password', 'google'], default: 'password' },
    // False while the stored password is the random placeholder of a Google-created
    // account. It becomes true when the person chooses a password via "Forgot password".
    passwordSet: { type: Boolean, default: true },

    // --- Brute-force protection and session control ------------------------
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date },
    // Added to the JWT; bumping it signs the user out of every device at once.
    tokenVersion: { type: Number, default: 0 },
    lastLoginAt: { type: Date },

    // --- Address book and loyalty coins -------------------------------------
    addresses: { type: [addressSchema], default: [] },
    coins: { type: Number, default: 0, min: 0 },
    coinLedger: { type: [coinEntrySchema], default: [] },

    // --- Referral programme (see services/referralService.js) ---------------
    referralCode: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
    referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    // Set once, atomically, when the referral bonus has been paid.
    referralRewardedAt: { type: Date },
  },
  { timestamps: true }
);

// Hash the password only when it was set or changed, so saving other fields
// (for example the last login time) never re-hashes an existing hash.
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
});

// Compare a typed password with the stored hash.
userSchema.methods.matchPassword = function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

// True while the account is temporarily locked after too many wrong passwords.
userSchema.methods.isLocked = function () {
  return Boolean(this.lockUntil && this.lockUntil > new Date());
};

// Only an explicit `false` means the email still has to be confirmed.
userSchema.methods.needsVerification = function () {
  return this.emailVerified === false;
};

module.exports = mongoose.model('User', userSchema);
