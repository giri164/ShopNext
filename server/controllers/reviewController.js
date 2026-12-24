/**
 * Product reviews: anyone can read them (with a 'verified purchase' flag); a signed-in
 * customer can write one review per product (enforced by a unique index). Every new
 * review recalculates the product's average rating.
 */
const Review = require('../models/Review');
const Product = require('../models/Product');
const Order = require('../models/Order');
const { REVENUE_STATUSES } = require('../utils/constants');
const { parsePagination } = require('../utils/helpers');

// GET /api/products/:id/reviews: paged reviews. Each one carries `verified: true` when its author really bought the product.
const getProductReviews = async (req, res) => {
  const { page, limit } = parsePagination(req.query, 10, 50);
  const filter = { product: req.params.id };

  const [reviews, total] = await Promise.all([
    Review.find(filter, { name: 1, rating: 1, comment: 1, createdAt: 1, user: 1 })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .read('secondaryPreferred')
      .lean(),
    Review.countDocuments(filter).read('secondaryPreferred'),
  ]);

  const buyers = new Set((await Order.distinct('user', {
    user: { $in: reviews.map((review) => review.user) },
    'items.product': req.params.id,
    status: { $in: [...REVENUE_STATUSES] },
  })).map(String));
  res.json({
    reviews: reviews.map(({ user, ...review }) => ({ ...review, verified: buyers.has(String(user)) })),
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    total,
  });
};

// POST /api/products/:id/reviews
const createReview = async (req, res) => {
  const { rating, comment } = req.body || {};
  const stars = Number(rating);

  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    res.status(400);
    throw new Error('Rating must be a whole number from 1 to 5');
  }
  if (typeof comment !== 'string' || !comment.trim()) {
    res.status(400);
    throw new Error('Comment is required');
  }
  if (comment.trim().length > 1000) {
    res.status(400);
    throw new Error('Comment is too long');
  }

  const product = await Product.findById(req.params.id);
  if (!product) {
    res.status(404);
    throw new Error('Product not found');
  }

  const purchased = await Order.exists({
    user: req.user._id,
    'items.product': product._id,
    status: { $in: [...REVENUE_STATUSES] },
  });
  if (!purchased) {
    res.status(403);
    throw new Error('You can only review products you have bought');
  }

  const already = await Review.exists({ product: product._id, user: req.user._id });
  if (already) {
    res.status(400);
    throw new Error('You have already reviewed this product');
  }

  const review = await Review.create({
    product: product._id,
    user: req.user._id,
    name: req.user.name,
    rating: stars,
    comment: comment.trim(),
  });
  await Review.recalcProductRating(product._id);

  res.status(201).json(review);
};

module.exports = { getProductReviews, createReview };
