const { CATEGORIES } = require('../utils/constants');

const PHOTO_IDS = {
  Makeup: ['1524504388940-b1c1722653e1', '1596462502278-27bfdc403348', '1586495777451-585cacc63f4a'],
  Skincare: ['1556228578-8c89e6adf883', '1571781926291-c477ebfd024b', '1620916566398-39f1143ab7be'],
  Haircare: ['1522337360788-8b13dee7a37e', '1527799820374-dcf8d9d4a388', '1560869713-7d0a29430803'],
  Fragrance: ['1541643600914-78b084683601', '1594035910387-fea47794261f', '1592945403244-b3fbafd7f539'],
  'Bath & Body': ['1608571423902-eed4a5ad8108', '1556228720-195a672e8a03', '1608248597279-f99d160bfcbc'],
  "Men's Grooming": ['1506794778202-cad84cf45f1d', '1621607512214-68297480165e', '1622287162716-f311baa1a2b8'],
  Wellness: ['1505751172876-fa1923c5c528', '1547592180-85f173990554', '1515377905703-c4788e51af15'],
  Mobiles: ['1511707171634-5f897ff02aa9', '1598327105666-5b89351aff97', '1605236453806-6ff36851218e'],
  Laptops: ['1496181133206-80ce9b88a853', '1517336714731-489689fd1ca8', '1588872657578-7efd1f1555ed'],
  Audio: ['1505740420928-5e560c06d30e', '1484704849700-f032a568e944', '1546435770-a3e426bf472b'],
  Cameras: ['1516035069371-29a1b244cc32', '1502920917128-1aa500764cbd', '1452780212940-6f5c0d14d848'],
  Watches: ['1524592094714-0f0654e20314', '1523275335684-37898b6baf30', '1539874754764-5a96559165b0'],
  Apparel: ['1521572163474-6864f9cf17d4', '1483985988355-763728e1935b', '1445205170230-053b83016050'],
  Shoes: ['1542291026-7eec264c27ff', '1549298916-b41d501d3772', '1460353581641-37baddab0fa2'],
  Books: ['1512820790803-83ca734da794', '1495446815901-a7297e633e8d', '1524995997946-a1c2e315a42f'],
};

const BRAND_WORDS = ['Aurelle', 'Nova', 'Urban', 'Core', 'Velora', 'Prime', 'Nexa', 'Everwell', 'Luma', 'Crafted'];
const NAME_WORDS = ['Essential', 'Premium', 'Classic', 'Pro', 'Studio', 'Daily', 'Elite', 'Smart', 'Signature', 'Comfort'];

function imageFor(category, index) {
  const ids = PHOTO_IDS[category];
  const id = ids[index % ids.length];
  return `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=800&q=80`;
}

function generateProducts(existingCount = 0, total = 10000) {
  if (!Number.isInteger(total) || total < existingCount) {
    throw new Error('Generated catalog total must be at least the existing product count');
  }

  const products = [];
  for (let i = 0; i < total - existingCount; i++) {
    const category = CATEGORIES[i % CATEGORIES.length];
    const brand = BRAND_WORDS[i % BRAND_WORDS.length];
    const edition = NAME_WORDS[(i * 3) % NAME_WORDS.length];
    const mrp = 299 + ((i * 137) % 4700);
    const price = Math.max(149, mrp - ((i * 29) % 700));
    products.push({
      name: `${brand} ${edition} ${category} ${existingCount + i + 1}`,
      brand,
      description: `A high-quality ${edition.toLowerCase()} ${category.toLowerCase()} choice designed for everyday use, dependable performance and modern style.`,
      price,
      mrp,
      highlights: ['Quality tested', 'Fast delivery', 'Easy returns', 'Popular choice'],
      howToUse: 'Follow the included product instructions for best results.',
      ingredients: category === 'Skincare' || category === 'Makeup' || category === 'Haircare' ? 'Dermatologist-tested formula' : '',
      tags: i % 5 === 0 ? ['Bestseller'] : i % 7 === 0 ? ['New'] : ['Popular'],
      image: imageFor(category, i),
      category,
      stock: i % 11 === 0 ? 0 : 5 + (i * 7) % 196,
      rating: 3.5 + (i % 15) / 10,
      numReviews: i % 23,
      variants: [],
    });
  }
  return products;
}

module.exports = { generateProducts, imageFor };
