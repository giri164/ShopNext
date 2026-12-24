/**
 * Database seed: loads the 10,000-product catalogue, coupons, sample reviews and
 * the first accounts.
 *
 *   npm run seed                      (local development)
 *
 * It DELETES existing orders, carts, reviews, products, users, coupons and
 * wishlists, so it has safety rails:
 *  - on a database that already holds users or orders it stops, unless you
 *    explicitly confirm with SEED_CONFIRM=yes (or the --force flag);
 *  - in production it never creates the well-known demo accounts. You must
 *    provide SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (10+ characters), and no
 *    demo customer is created.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Product = require('../models/Product');
const Review = require('../models/Review');
const Cart = require('../models/Cart');
const Order = require('../models/Order');
const Coupon = require('../models/Coupon');
const Wishlist = require('../models/Wishlist');
const RecentView = require('../models/RecentView');
const products = require('./products');
const { generateProducts, imageFor } = require('./generateProducts');

const sampleReviews = [
  { rating: 5, comment: 'Excellent quality, totally worth the price.' },
  { rating: 4, comment: 'Very good product, delivery was quick.' },
  { rating: 3, comment: 'Okay for the price, could be better.' },
];

const seed = async () => {
  const production = process.env.NODE_ENV === 'production';
  const confirmed = process.env.SEED_CONFIRM === 'yes' || process.argv.includes('--force');
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || '';

  // Never seed a real site with the published demo password.
  if (production && (!adminEmail || adminPassword.length < 10)) {
    console.error('Refusing to seed production: set SEED_ADMIN_EMAIL and a SEED_ADMIN_PASSWORD of at least 10 characters.');
    process.exit(1);
  }

  await connectDB();

  // Never wipe a database that is already in use by accident.
  const [users, orders] = await Promise.all([User.countDocuments(), Order.countDocuments()]);
  if ((users > 0 || orders > 0) && !confirmed) {
    console.error(`This database already has ${users} user(s) and ${orders} order(s). Seeding would delete them.`);
    console.error('Run again with SEED_CONFIRM=yes (or --force) if you really want that.');
    await mongoose.disconnect();
    process.exit(1);
  }

  await Promise.all([
    Order.deleteMany(), Cart.deleteMany(), Review.deleteMany(),
    Product.deleteMany(), User.deleteMany(), Coupon.deleteMany(), Wishlist.deleteMany(), RecentView.deleteMany(),
  ]);
  
  await Promise.all([User, Product, Review, Cart, Order, Coupon, Wishlist, RecentView].map((model) => model.syncIndexes()));

  
  // Development uses the documented demo accounts; production uses the credentials supplied above.
  const admin = await User.create({
    name: 'Admin',
    email: adminEmail || 'admin@shop.com',
    password: adminPassword || 'admin123',
    isAdmin: true,
    emailVerified: true,
  });
  const user = production ? null : await User.create({ name: 'Test User', email: 'user@shop.com', password: 'user123', emailVerified: true });

  const existingWithRemoteImages = products.map((product, index) => ({
    ...product,
    image: imageFor(product.category, index),
  }));
  const catalog = [
    ...existingWithRemoteImages,
    ...generateProducts(products.length, 10000),
  ];
  const created = await Product.insertMany(catalog, { ordered: true });
  const yearAhead = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  await Coupon.create([
    { code: 'WELCOME10', type: 'PERCENT', value: 10, minOrderValue: 500, maxDiscount: 2000, usageLimit: 100, expiresAt: yearAhead, description: '10% off your order, up to ₹2,000' },
    { code: 'FLAT100', type: 'FIXED', value: 100, minOrderValue: 999, expiresAt: yearAhead, description: '₹100 off on orders above ₹999' },
    { code: 'SHOPNEST20', type: 'PERCENT', value: 20, minOrderValue: 2999, maxDiscount: 1000, expiresAt: yearAhead, description: '20% off up to ₹1,000 on orders above ₹2,999' },
    { code: 'FREESHIP', type: 'SHIP', value: 0, minOrderValue: 299, expiresAt: yearAhead, description: 'Free standard shipping on orders above ₹299' },
  ]);

  
  for (const [i, product] of created.slice(0, 6).entries()) {
    for (const [j, reviewer] of [admin, user].filter(Boolean).entries()) {
      const sample = sampleReviews[(i + j) % sampleReviews.length];
      await Review.create({ product: product._id, user: reviewer._id, name: reviewer.name, ...sample });
    }
    await Review.recalcProductRating(product._id);
  }

  console.log(`Database seeded: ${user ? 2 : 1} user(s), ${created.length} products, sample reviews`);
  await mongoose.disconnect();
};

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
