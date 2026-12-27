/**
 * Offline regression check for the image and checkout repair.
 * Run from client: node e2e/recovery-check.mjs
 * Uses real Axios + the demo adapter and order functions. No MongoDB, Razorpay
 * or other network service is contacted; all customer details are fictional.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temp = fs.mkdtempSync(path.join(root, ".recovery-test-"));
const storage = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  },
});
globalThis.__shopnestTestEnv = { MODE: "development", VITE_DEMO_MODE: "true", BASE_URL: "/" };

// Adapt Vite's env and extensionless imports for native Node ESM.
for (const folder of ["api", "utils"]) {
  fs.mkdirSync(path.join(temp, folder));
  for (const name of fs.readdirSync(path.join(root, "src", folder))) {
    if (!/\.(js|json)$/.test(name)) continue;
    const source = path.join(root, "src", folder, name);
    if (name.endsWith(".json")) {
      fs.copyFileSync(source, path.join(temp, folder, name));
      continue;
    }
    const code = fs.readFileSync(source, "utf8")
      .replaceAll("import.meta.env", "globalThis.__shopnestTestEnv")
      .replace(/(from\s+["'])(\.[^"']+)(["'])/g, (_, before, spec, after) =>
        before + spec + (spec.endsWith(".json") ? after + ' with { type: "json" }' : spec.endsWith(".js") ? after : ".js" + after))
      .replace(/import\(["'](\.[^"']+?)["']\)/g, (_, spec) => `import("${spec.endsWith(".js") ? spec : spec + ".js"}")`);
    fs.writeFileSync(path.join(temp, folder, name), code);
  }
}
const load = (name) => import(pathToFileURL(path.join(temp, name)).href);

try {
  const { productPhoto } = await load("utils/productPhotos.js");
  const { imageFor, generateProducts } = require("../../server/seed/generateProducts");
  const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src/api/catalog.json"), "utf8"));
  for (const p of catalogue) {
    const url = productPhoto(p);
    assert.ok(url.startsWith("/shopnest-products/"), p.name);
    assert.ok(fs.existsSync(path.join(root, "public", url.slice(1))), p.name + ": " + url);
    // The database seed deliberately replaces every original image with one
    // of three category photos. Each of those must resolve to the named asset.
    for (let i = 0; i < 3; i++) {
      assert.equal(productPhoto({ ...p, image: imageFor(p.category, i) }), url, p.name);
    }
  }
  const phone = catalogue[0];
  const expected = productPhoto(phone);
  assert.equal(productPhoto({ name: phone.name, image: "https://picsum.photos/seed/old/600/600" }), expected);
  assert.equal(productPhoto({ name: phone.name, image: "/mern-shop/shopnest-products/not-present.svg" }), expected);
  assert.equal(productPhoto({ name: phone.name, image: "/old/shopnest-products/NOVA-X5-SMARTPHONE.WEBP" }), expected);
  assert.equal(productPhoto({ name: phone.name, image: "https://example.com/custom.webp" }), "https://example.com/custom.webp");
  const differentUnsplash = "https://images.unsplash.com/photo-1234567890123-custom?w=800";
  assert.equal(productPhoto({ name: phone.name, image: differentUnsplash }), differentUnsplash);
  // Unknown generated records must not be given a different product's photo.
  const generated = generateProducts(catalogue.length, 10000);
  for (const p of generated) assert.equal(productPhoto(p), p.image, p.name);
  console.log("PASS: all " + catalogue.length + " named catalogue products use their bundled files for legacy seed images; custom URLs and " + generated.length + " unmatched generated records remain unchanged.");

  const { default: api, preview } = await load("api/axios.js");
  const orderApi = await load("api/orders.js");
  assert.equal(preview, true);
  assert.equal(orderApi.IS_DEMO, true);
  assert.equal((await api.get("/api/config")).data.sandboxPayments, true);
  assert.equal((await api.get("/api/cart")).data.items.length, 0);
  const variantProduct = catalogue.find((p) => p.variants?.filter((v) => v.stock >= 2).length >= 2);
  const [a, b] = variantProduct.variants.filter((v) => v.stock >= 2);
  await api.post("/api/cart", { productId: variantProduct._id, qty: 1, variantSku: a.sku });
  await api.post("/api/cart", { productId: variantProduct._id, qty: 1, variantSku: b.sku });
  await api.put("/api/cart/" + variantProduct._id, { qty: 2, variantSku: a.sku });
  let rows = (await api.get("/api/cart")).data.items;
  assert.equal(rows.length, 2);
  assert.equal(rows.find((i) => i.variantSku === a.sku).qty, 2);
  await api.delete("/api/cart/" + variantProduct._id + "?variantSku=" + encodeURIComponent(b.sku));
  rows = (await api.get("/api/cart")).data.items;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].variantSku, a.sku);
  const storageRows = JSON.parse(storage.get("shopnest_demo_cart_v1"));
  assert.equal(storageRows.length, 1);
  assert.equal(storageRows[0].qty, 2);
  await api.delete("/api/cart");
  console.log("PASS: demo configuration, persisted cart, separate variants, update and remove.");

  const item = catalogue.find((p) => !p.variants?.length && p.stock > 0 && p.price > 0 && p.price < 3000);
  const shippingAddress = { fullName: "Demo Shopper", phone: "9000000000", address: "Test Street", city: "Bengaluru", state: "Karnataka", postalCode: "560001", country: "India" };
  async function place() {
    await api.post("/api/cart", { productId: item._id, qty: 1 });
    const lines = (await api.get("/api/cart")).data.items.map((i) => ({ id: i.product._id, product: i.product, quantity: i.qty, variantSku: i.variantSku }));
    const quote = await orderApi.quoteOrder({ items: lines, pincode: shippingAddress.postalCode });
    const order = await orderApi.createOrder({ items: lines, shippingAddress });
    assert.equal(order.total, quote.total);
    assert.equal(order.status, "PENDING_PAYMENT");
    assert.equal((await api.get("/api/cart")).data.items.length, 0);
    assert.equal((await orderApi.getOrder(order.id)).status, "PENDING_PAYMENT");
    return order;
  }
  const first = await place();
  await assert.rejects(orderApi.payOrder(first.id, { method: "CARD", simulateFailure: true }));
  assert.equal((await orderApi.getOrder(first.id)).status, "PAYMENT_FAILED");
  await orderApi.payOrder(first.id, { method: "CARD", simulateFailure: false });
  assert.equal((await orderApi.getOrder(first.id)).status, "PAID");
  console.log("PASS: checkout quote, order creation, cart clearing, card failure and retry.");

  const second = await place();
  await orderApi.startUpi(second.id, "shopper@nestpay");
  await orderApi.respondUpi(second.id, "decline");
  assert.equal((await orderApi.getUpi(second.id)).status, "FAILED");
  await orderApi.startUpi(second.id, "shopper@nestpay");
  await orderApi.respondUpi(second.id, "approve");
  assert.equal((await orderApi.getOrder(second.id)).status, "PAID");
  console.log("PASS: sandbox UPI decline, retry and approval.");

  const third = await place();
  await orderApi.confirmCod(third.id);
  const cod = await orderApi.getOrder(third.id);
  assert.equal(cod.status, "PROCESSING");
  assert.equal(cod.payment.method, "COD");
  assert.equal(cod.total, third.total + 29);
  console.log("PASS: Cash on Delivery and handling fee.");
  console.log("All offline regression checks passed. No real payment was attempted.");
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
