const test = require('node:test');
const assert = require('node:assert/strict');
const { generateProducts, imageFor } = require('../seed/generateProducts');
const { CATEGORIES } = require('../utils/constants');

test('catalog generator creates exactly 10,000 products across every category', () => {
  const existing = [{ name: 'Existing Product', category: 'Mobiles' }];
  const generated = generateProducts(existing.length, 10000);
  const catalog = [...existing, ...generated];

  assert.equal(catalog.length, 10000);
  assert.ok(CATEGORIES.every((category) => catalog.some((product) => product.category === category)));
  assert.equal(new Set(catalog.map((product) => product.name)).size, 10000);
});

test('generated product images use real Unsplash image URLs', () => {
  const url = imageFor('Mobiles', 0);
  assert.match(url, /^https:\/\/images\.unsplash\.com\/photo-[a-zA-Z0-9-]+\?/);
});
