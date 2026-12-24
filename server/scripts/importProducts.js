/**
 * Command line product importer. Logs in as an administrator and sends a CSV or
 * JSON file to POST /api/products/bulk in batches.
 *
 * Usage (see usage() below):
 *   ADMIN_EMAIL=you@shop.com ADMIN_PASSWORD=... npm run import:products -- --file=seed/products-1000.csv --api=http://localhost:5000
 */
const fs = require('fs');
const path = require('path');
const { csvToObjects } = require('../utils/csv');

const args = Object.fromEntries(
  process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => {
    const [key, ...rest] = a.slice(2).split('=');
    return [key, rest.length ? rest.join('=') : true];
  })
);

// Print how to run the script.
const usage = () => {
  console.log([
    'Import products through the admin API.',
    '',
    '  ADMIN_EMAIL=you@shop.com ADMIN_PASSWORD=... node scripts/importProducts.js --file=seed/products-1000.csv --api=http://localhost:5000',
    '',
    'Options:',
    '  --file=PATH   CSV file (see seed/products-1000.csv for the columns) or a JSON array',
    '  --api=URL     Backend address (default http://localhost:5000)',
    '  --chunk=N     Products per request, 1 to 500 (default 100)',
    '',
    'Instead of ADMIN_EMAIL and ADMIN_PASSWORD you can set ADMIN_TOKEN to a valid admin token.',
    'Products whose name already exists are skipped, so the command is safe to run twice.',
  ].join('\n'));
};

// Read the products from a .csv or .json file.
const readProducts = (file) => {
  const text = fs.readFileSync(file, 'utf8');
  if (path.extname(file).toLowerCase() === '.json') {
    const data = JSON.parse(text);
    if (!Array.isArray(data)) throw new Error('The JSON file must contain a list of products');
    return data;
  }
  return csvToObjects(text);
};

// Small fetch wrapper that sends JSON and turns an error answer into a thrown Error.
const call = async (api, route, options = {}) => {
  const response = await fetch(`${api}${route}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${response.status} ${body.message || response.statusText}`);
  return body;
};

(async () => {
  if (!args.file || args.help) {
    usage();
    process.exit(args.help ? 0 : 1);
  }
  const api = String(args.api || 'http://localhost:5000').replace(/\/+$/, '');
  const chunk = Math.min(500, Math.max(1, Number(args.chunk) || 100));
  const products = readProducts(path.resolve(args.file));
  if (!products.length) throw new Error('No products found in the file');

  let token = process.env.ADMIN_TOKEN;
  if (!token) {
    if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (or ADMIN_TOKEN)');
    const login = await call(api, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }),
    });
    token = login.token;
    if (!token) throw new Error('Login did not return a token. Use ADMIN_TOKEN for accounts that need an email code.');
  }

  const totals = { created: 0, skipped: 0, errors: 0 };
  const problems = [];
  for (let start = 0; start < products.length; start += chunk) {
    const part = products.slice(start, start + chunk);
    const result = await call(api, '/api/products/bulk', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ products: part }),
    });
    totals.created += result.created;
    totals.skipped += result.skipped.length;
    totals.errors += result.errors.length;
    result.errors.forEach((e) => problems.push(`row ${start + e.row} (${e.name}): ${e.message}`));
    console.log(`${Math.min(start + chunk, products.length)}/${products.length} sent: ${totals.created} created, ${totals.skipped} skipped, ${totals.errors} with errors`);
  }
  if (problems.length) console.log(`\nProblems:\n${problems.slice(0, 20).join('\n')}${problems.length > 20 ? `\n...and ${problems.length - 20} more` : ''}`);
  console.log(`\nDone. ${totals.created} products added.`);
})().catch((error) => {
  console.error(`Import failed: ${error.message}`);
  process.exit(1);
});
