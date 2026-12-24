/**
 * Product controller: browsing (public) and catalogue management (admin).
 *
 * Browsing supports search, category, brand, price range, rating, tags, stock and
 * sorting, all executed in MongoDB with indexes. Admin tools include single
 * create/update/delete and bulk create/update/delete for importing many products.
 */
const Product = require('../models/Product');
const { CATEGORIES } = require('../utils/constants');
const { escapeRegex, parsePagination } = require('../utils/helpers');
const { normalizeProduct } = require('../utils/productInput');
const { httpError } = require('../utils/validation');

// Fields sent for list pages. Long text (description, ingredients) is left out to keep the response small.
const LIST_FIELDS = { name: 1, brand: 1, price: 1, mrp: 1, tags: 1, image: 1, category: 1, stock: 1, rating: 1, numReviews: 1, 'variants.sku': 1 };

// Run a filtered, sorted, paged query and return the products with the total count.
const findPage = async (filter, sort, projection, page, limit) => {
  const [products, total] = await Promise.all([
    Product.find(filter, projection)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .read('secondaryPreferred')
      .lean(),
    Product.countDocuments(filter).read('secondaryPreferred'),
  ]);
  return { products, page, pages: Math.max(1, Math.ceil(total / limit)), total };
};

// GET /api/products: the catalogue with filters (?search, ?category, ?brand=a,b, ?tag, ?minPrice, ?maxPrice, ?rating, ?inStock=true, ?ids=a,b), sorting (?sort) and paging (?page, ?limit). Invalid filter values answer 400.
const getProducts = async (req, res) => {
  const { page, limit } = parsePagination(req.query);
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const baseFilter = category ? { category } : {};
  const brands = typeof req.query.brand === 'string' ? req.query.brand.split(',').map((b) => b.trim()).filter(Boolean).slice(0, 20) : [];
  if (brands.length) baseFilter.brand = { $in: brands };
  const tag = typeof req.query.tag === 'string' ? req.query.tag.trim() : '';
  if (tag) baseFilter.tags = tag;
  if (typeof req.query.ids === 'string' && req.query.ids.trim()) {
    const ids = req.query.ids.split(',').map((id) => id.trim()).filter((id) => /^[a-f0-9]{24}$/i.test(id)).slice(0, 50);
    baseFilter._id = { $in: ids };
  }

  const minPrice = req.query.minPrice !== undefined ? Number(req.query.minPrice) : null;
  const maxPrice = req.query.maxPrice !== undefined ? Number(req.query.maxPrice) : null;
  const minRating = req.query.rating !== undefined ? Number(req.query.rating) : null;
  if ((minPrice !== null && (!Number.isFinite(minPrice) || minPrice < 0)) ||
      (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0)) ||
      (minRating !== null && (!Number.isFinite(minRating) || minRating < 0 || minRating > 5))) {
    res.status(400);
    throw new Error('Invalid filter values');
  }
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    res.status(400);
    throw new Error('Minimum price cannot exceed maximum price');
  }
  if (minPrice !== null || maxPrice !== null) {
    baseFilter.price = {};
    if (minPrice !== null) baseFilter.price.$gte = minPrice;
    if (maxPrice !== null) baseFilter.price.$lte = maxPrice;
  }
  if (minRating !== null) baseFilter.rating = { $gte: minRating };
  if (req.query.inStock === 'true') baseFilter.stock = { $gt: 0 };

  const sortOptions = {
    priceAsc: { price: 1, createdAt: -1 },
    priceDesc: { price: -1, createdAt: -1 },
    newest: { createdAt: -1 },
    rating: { rating: -1, numReviews: -1, createdAt: -1 },
    popularity: { numReviews: -1, rating: -1, createdAt: -1 },
  };
  const sort = sortOptions[req.query.sort] || sortOptions.newest;

  let result;
  if (search) {
    const escapedSearch = escapeRegex(search);
    const partialFilter = {
      ...baseFilter,
      $or: [
        { name: { $regex: escapedSearch, $options: 'i' } },
        { brand: { $regex: escapedSearch, $options: 'i' } },
        { description: { $regex: escapedSearch, $options: 'i' } },
        { category: { $regex: escapedSearch, $options: 'i' } },
      ],
    };
    result = await findPage(partialFilter, sort, LIST_FIELDS, page, limit);
  } else {
    result = await findPage(baseFilter, sort, LIST_FIELDS, page, limit);
  }

  res.set('Cache-Control', 'public, max-age=30');
  res.json(result);
};

// GET /api/products/facets: brands with counts and the price range for the current category, used by the filter sidebar.
const getFacets = async (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const match = category ? { category } : {};
  const [brands, range] = await Promise.all([
    Product.aggregate([{ $match: match }, { $group: { _id: '$brand', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }, { $limit: 40 }]),
    Product.aggregate([{ $match: match }, { $group: { _id: null, min: { $min: '$price' }, max: { $max: '$price' } } }]),
  ]);
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    brands: brands.map((b) => ({ name: b._id, count: b.count })),
    minPrice: range[0]?.min ?? 0,
    maxPrice: range[0]?.max ?? 0,
  });
};

// GET /api/products/categories
const getCategories = (req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.json(CATEGORIES);
};

// GET /api/products/:id: a single product with its full details.
const getProductById = async (req, res) => {
  const product = await Product.findById(req.params.id).read('secondaryPreferred').lean();
  if (!product) {
    res.status(404);
    throw new Error('Product not found');
  }
  res.json(product);
};

// GET /api/products/suggest?q=: fast search suggestions for the header search box.
const suggestProducts = async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
  if (q.length < 2) return res.json({ products: [], categories: [] });
  const pattern = { $regex: escapeRegex(q), $options: 'i' };
  const products = await Product.find(
    { $or: [{ name: pattern }, { brand: pattern }, { category: pattern }] },
    { name: 1, brand: 1, price: 1, image: 1, category: 1 }
  ).sort({ numReviews: -1, rating: -1 }).limit(6).read('secondaryPreferred').lean();
  const categories = CATEGORIES.filter((c) => c.toLowerCase().includes(q.toLowerCase())).slice(0, 3);
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ products, categories });
};

// GET /api/products/:id/related: same-category products first, then others, for the 'You may also like' rail.
const getRelatedProducts = async (req, res) => {
  const product = await Product.findById(req.params.id, { category: 1, price: 1 }).lean();
  if (!product) {
    res.status(404);
    throw new Error('Product not found');
  }
  const products = await Product.find(
    { _id: { $ne: product._id }, category: product.category },
    LIST_FIELDS
  ).sort({ rating: -1, numReviews: -1 }).limit(8).read('secondaryPreferred').lean();
  if (products.length < 4) {
    const more = await Product.find(
      { _id: { $nin: [product._id, ...products.map((p) => p._id)] }, price: { $gte: product.price * 0.4, $lte: product.price * 2.5 } },
      LIST_FIELDS
    ).sort({ rating: -1 }).limit(8 - products.length).lean();
    products.push(...more);
  }
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ products });
};

// The fields an admin may set on a product. Anything else in the request is ignored.
const PRODUCT_FIELDS = ['name', 'brand', 'description', 'price', 'mrp', 'image', 'category', 'stock', 'variants', 'highlights', 'howToUse', 'ingredients', 'tags'];

// POST /api/products (admin)
const createProduct = async (req, res) => {
  const body = req.body || {};
  const data = Object.fromEntries(PRODUCT_FIELDS.map((f) => [f, body[f]]));
  if (data.variants) {
    if (!Array.isArray(data.variants)) { res.status(400); throw new Error('Variants must be an array'); }
    const skus = data.variants.map((v) => String(v.sku || '').trim());
    if (skus.some((sku) => !sku) || new Set(skus).size !== skus.length) {
      res.status(400); throw new Error('Each variant needs a unique SKU');
    }
    data.variants = data.variants.map((v) => ({
      sku: String(v.sku).trim(),
      name: String(v.name || ''),
      size: String(v.size || ''),
      color: String(v.color || ''),
      price: v.price === undefined || v.price === '' ? undefined : Number(v.price),
      stock: Number(v.stock),
    })).filter((v) => Number.isFinite(v.stock) && v.stock >= 0);
  }
  const product = await Product.create(data);
  res.status(201).json(product);
};

// PUT /api/products/:id (admin)
const updateProduct = async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    res.status(404);
    throw new Error('Product not found');
  }
  const body = req.body || {};
  PRODUCT_FIELDS.forEach((f) => {
    if (body[f] !== undefined) product[f] = body[f];
  });
  if (body.variants !== undefined) {
    if (!Array.isArray(body.variants)) { res.status(400); throw new Error('Variants must be an array'); }
    const skus = body.variants.map((v) => String(v.sku || '').trim());
    if (skus.some((sku) => !sku) || new Set(skus).size !== skus.length) {
      res.status(400); throw new Error('Each variant needs a unique SKU');
    }
  }
  res.json(await product.save());
};

// DELETE /api/products/:id (admin)
const deleteProduct = async (req, res) => {
  const product = await Product.findByIdAndDelete(req.params.id);
  if (!product) {
    res.status(404);
    throw new Error('Product not found');
  }
  res.json({ message: 'Product deleted' });
};

// Bulk requests are limited to 500 products so one call cannot overload the server.
const MAX_BULK = 500;

// Validate the list of product ids in a bulk request.
const idList = (value) => {
  const ids = Array.isArray(value) ? [...new Set(value.map(String))] : [];
  if (!ids.length) throw httpError(400, 'Choose at least one product');
  if (ids.length > MAX_BULK) throw httpError(400, `Choose at most ${MAX_BULK} products at a time`);
  if (ids.some((id) => !/^[a-f0-9]{24}$/i.test(id))) throw httpError(400, 'One or more product ids are invalid');
  return ids;
};

// POST /api/products/bulk (admin): add many products. Duplicate names are skipped and each rejected row is reported with its reasons.
const bulkCreateProducts = async (req, res) => {
  const list = req.body && req.body.products;
  if (!Array.isArray(list) || !list.length) throw httpError(400, 'Send a non-empty products list');
  if (list.length > MAX_BULK) throw httpError(400, `Send at most ${MAX_BULK} products per request`);

  const errors = [];
  const valid = [];
  list.forEach((row, index) => {
    const { data, errors: problems } = normalizeProduct(row);
    if (problems.length) errors.push({ row: index + 1, name: String((row && row.name) || '').slice(0, 80), message: problems.join('; ') });
    else valid.push([index + 1, data]);
  });

  const existing = new Set(
    (await Product.find({ name: { $in: valid.map(([, data]) => data.name) } }).select('name').lean()).map((product) => product.name)
  );
  const seen = new Set();
  const skipped = [];
  const toInsert = [];
  valid.forEach(([row, data]) => {
    if (existing.has(data.name) || seen.has(data.name)) {
      skipped.push({ row, name: data.name, message: 'A product with this name already exists' });
      return;
    }
    seen.add(data.name);
    toInsert.push({ ...data, rating: 0, numReviews: 0 });
  });
  const created = toInsert.length ? await Product.insertMany(toInsert, { ordered: false }) : [];
  res.status(201).json({ created: created.length, skipped, errors });
};

// PUT /api/products/bulk (admin): change the price (by percent) or the stock of many products with one database pipeline update.
const bulkUpdateProducts = async (req, res) => {
  const ids = idList(req.body && req.body.ids);
  const body = req.body || {};
  const has = (key) => body[key] !== undefined && body[key] !== null && body[key] !== '';
  if (!has('priceChangePercent') && !has('stock')) throw httpError(400, 'Choose a price change or a stock level');
  let modified = 0;

  if (has('priceChangePercent')) {
    const percent = Number(body.priceChangePercent);
    if (!Number.isFinite(percent) || percent < -90 || percent > 500 || percent === 0) {
      throw httpError(400, 'Price change must be between -90% and 500%, and not zero');
    }
    const factor = 1 + percent / 100;
    const result = await Product.updateMany({ _id: { $in: ids } }, [{
      $set: {
        price: { $max: [1, { $round: [{ $multiply: ['$price', factor] }, 0] }] },
        mrp: { $cond: [{ $gt: ['$mrp', 0] }, { $max: [1, { $round: [{ $multiply: ['$mrp', factor] }, 0] }] }, '$mrp'] },
        variants: {
          $map: {
            input: '$variants',
            as: 'v',
            in: { $mergeObjects: ['$$v', { price: { $cond: [{ $gt: ['$$v.price', 0] }, { $round: [{ $multiply: ['$$v.price', factor] }, 0] }, '$$v.price'] } }] },
          },
        },
      },
    }], { updatePipeline: true });
    modified = result.modifiedCount;
  }

  if (has('stock')) {
    const stock = Number(body.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) throw httpError(400, 'Stock must be a whole number of 0 or more');
    const result = await Product.updateMany({ _id: { $in: ids } }, [{
      $set: {
        variants: { $map: { input: '$variants', as: 'v', in: { $mergeObjects: ['$$v', { stock }] } } },
        stock: { $cond: [{ $gt: [{ $size: '$variants' }, 0] }, { $multiply: [stock, { $size: '$variants' }] }, stock] },
      },
    }], { updatePipeline: true });
    modified = Math.max(modified, result.modifiedCount);
  }
  res.json({ matched: ids.length, modified });
};

// DELETE /api/products/bulk (admin)
const bulkDeleteProducts = async (req, res) => {
  const ids = idList(req.body && req.body.ids);
  const result = await Product.deleteMany({ _id: { $in: ids } });
  res.json({ deleted: result.deletedCount });
};

module.exports = {
  bulkCreateProducts, bulkUpdateProducts, bulkDeleteProducts,
  getProducts, getCategories, getFacets, getProductById, suggestProducts, getRelatedProducts,
  createProduct, updateProduct, deleteProduct,
};
