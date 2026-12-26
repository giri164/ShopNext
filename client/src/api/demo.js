/**
 * Demo-mode backend: an axios adapter that answers API calls from the bundled
 * catalogue (catalog.json) and from localStorage, so the whole site runs with no
 * server, database or email. It understands the routes the pages use (products,
 * facets, suggestions, auth with the fixed code 123456, Google, addresses, wishlist,
 * reviews, admin dashboard ...). Used only when the app is built with --mode demo.
 */
import products from "./catalog.json";
import { DEFAULTS, deliveryOptions } from "../utils/delivery";
import { readCoupons, writeCoupons, evaluateCoupon, describeCoupon } from "./demoCoupons";
try {
  const saved=JSON.parse(localStorage.getItem("shopnest_admin_products_v3"))
  if(Array.isArray(saved))products.splice(0,products.length,...saved)
} catch {
  localStorage.removeItem("shopnest_admin_products_v3")
}
const CART_KEY = "shopnest_demo_cart_v1";
let wishlist = [];
let recent = [];
const reviews = {};
let addresses = [];
let profile = null;
let pendingName = "";
const PIN_AREAS = { 11: ["New Delhi", "Delhi"], 40: ["Mumbai", "Maharashtra"], 56: ["Bengaluru", "Karnataka"], 60: ["Chennai", "Tamil Nadu"], 70: ["Kolkata", "West Bengal"], 50: ["Hyderabad", "Telangana"], 41: ["Pune", "Maharashtra"], 38: ["Ahmedabad", "Gujarat"], 30: ["Jaipur", "Rajasthan"], 22: ["Lucknow", "Uttar Pradesh"] };
// A small inline picture (initials on a coloured disc) used as the demo Google profile photo.
const DEMO_AVATAR = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f59e0b"/><stop offset="1" stop-color="#ef4444"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#g)"/><text x="32" y="41" font-family="Arial" font-size="26" font-weight="700" text-anchor="middle" fill="#fff">AS</text></svg>');
const fail = (status, message, extra = {}) => {
  throw Object.assign(new Error(message), { response: { status, data: { message, ...extra } } });
};
const account = (email = "") => {
  const admin = String(email).trim().toLowerCase() === "admin@example.com";
  profile = profile && profile.email === String(email).trim().toLowerCase() ? profile : {
    _id: admin ? "demo-admin" : "demo",
    name: admin ? "Demo admin" : pendingName || "Demo shopper",
    email: String(email).trim().toLowerCase() || "shopper@example.com",
    phone: "",
    isAdmin: admin,
    emailVerified: true,
  };
  return profile;
};
const MESSAGES_KEY = "shopnest_demo_messages_v1";
const SUBSCRIBERS_KEY = "shopnest_demo_subscribers_v1";
const readList = (storageKey) => {
  try {
    const rows = JSON.parse(localStorage.getItem(storageKey));
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
};
const writeList = (storageKey, rows) => {
  localStorage.setItem(storageKey, JSON.stringify(rows));
  return rows;
};
const liveOffers = () =>
  readCoupons()
    .filter((c) => c.active && c.isPublic && (!c.expiresAt || new Date(c.expiresAt) > new Date()) && (c.usageLimit == null || c.usedCount < c.usageLimit))
    .map((c) => ({ code: c.code, type: c.type, value: c.value, minOrderValue: c.minOrderValue, maxDiscount: c.maxDiscount, expiresAt: c.expiresAt, description: describeCoupon(c) }));
const couponFields = (body, base = {}) => {
  const num = (v) => (v === "" || v == null ? null : Number(v));
  const data = {
    code: String(body.code ?? base.code ?? "").trim().toUpperCase(),
    type: body.type ?? base.type,
    value: Number(body.value ?? base.value ?? 0),
    description: String(body.description ?? base.description ?? "").slice(0, 160),
    minOrderValue: Number(body.minOrderValue ?? base.minOrderValue ?? 0) || 0,
    maxDiscount: num(body.maxDiscount !== undefined ? body.maxDiscount : base.maxDiscount),
    usageLimit: num(body.usageLimit !== undefined ? body.usageLimit : base.usageLimit),
    expiresAt: (body.expiresAt !== undefined ? body.expiresAt : base.expiresAt) || null,
    active: (body.active ?? base.active) !== false,
    isPublic: (body.isPublic ?? base.isPublic) !== false,
  };
  if (!/^[A-Z0-9_-]{3,20}$/.test(data.code)) fail(400, "Coupon code must be 3 to 20 letters, numbers, - or _");
  if (!["PERCENT", "FIXED", "SHIP"].includes(data.type)) fail(400, "Invalid coupon fields");
  if (data.type === "SHIP") data.value = 0;
  if (!Number.isFinite(data.value) || data.value < 0 || (data.type !== "SHIP" && data.value <= 0) || (data.type === "PERCENT" && data.value > 100)) fail(400, "Invalid coupon fields");
  return data;
};
const sortAddresses = () => [...addresses].sort((x, y) => Number(y.isDefault) - Number(x.isDefault));

function extra(config, resource, id, sub, body) {
  const method = config.method;
  // Public shop settings. googleClientId is empty on purpose: the Google button has its own demo mode.
  if (resource === "config") return { ...DEFAULTS, razorpay: false, sandboxPayments: true, googleClientId: "", referralBonus: 100, offers: liveOffers() };
  if (resource === "coupons") {
    if (id === "offers") return { offers: liveOffers() };
    if (id === "validate") return evaluateCoupon(body.code, Number(body.subtotal || 0));
    const list = readCoupons();
    if (method === "get" && !id) return { coupons: list };
    if (method === "post" && !id) {
      const data = couponFields(body);
      if (list.some((c) => c.code === data.code)) fail(409, "A coupon with this code already exists");
      const created = { ...data, _id: "dc" + Date.now(), usedCount: 0 };
      writeCoupons([created, ...list]);
      return created;
    }
    const index = list.findIndex((c) => c._id === id);
    if (index < 0) fail(404, "Coupon not found");
    if (method === "put") {
      const data = couponFields(body, list[index]);
      if (list.some((c, i) => i !== index && c.code === data.code)) fail(409, "A coupon with this code already exists");
      list[index] = { ...list[index], ...data };
      writeCoupons(list);
      return list[index];
    }
    if (method === "delete") {
      writeCoupons(list.filter((c) => c._id !== id));
      return { message: "Coupon deleted" };
    }
  }
  if (resource === "contact" && method === "post") {
    const email = String(body.email || "").trim();
    if (String(body.name || "").trim().length < 2) fail(400, "Name must be between 2 and 100 characters");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Enter a valid email address");
    if (String(body.message || "").trim().length < 10) fail(400, "Please write a short message (at least 10 characters)");
    writeList(MESSAGES_KEY, [{ _id: "m" + Date.now(), name: body.name.trim(), email, subject: String(body.subject || "").slice(0, 150), message: body.message.trim(), read: false, createdAt: new Date().toISOString() }, ...readList(MESSAGES_KEY)]);
    return { message: "Thanks for writing in. We will get back to you within one working day." };
  }
  if (resource === "newsletter" && method === "post") {
    const email = String(body.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Enter a valid email address");
    const rows = readList(SUBSCRIBERS_KEY);
    if (rows.some((row) => row.email === email)) return { alreadySubscribed: true, message: "You are already on the list. Thank you!" };
    writeList(SUBSCRIBERS_KEY, [{ _id: "s" + Date.now(), email, source: body.source || "footer", createdAt: new Date().toISOString() }, ...rows]);
    return { alreadySubscribed: false, message: "You are subscribed. Watch your inbox for offers." };
  }
  if (resource === "admin" && id === "messages") {
    const rows = readList(MESSAGES_KEY);
    if (method === "put" && sub) {
      const index = rows.findIndex((row) => row._id === sub);
      if (index < 0) fail(404, "Message not found");
      rows[index] = { ...rows[index], read: Boolean(body.read) };
      writeList(MESSAGES_KEY, rows);
      return rows[index];
    }
    if (method === "delete" && sub) {
      writeList(MESSAGES_KEY, rows.filter((row) => row._id !== sub));
      return { message: "Message deleted" };
    }
    const status = config.params?.status;
    const shown = rows.filter((row) => !status || (status === "unread" ? !row.read : row.read));
    return { messages: shown, unread: rows.filter((row) => !row.read).length, page: 1, pages: 1, total: shown.length };
  }
  if (resource === "admin" && id === "subscribers") {
    const rows = readList(SUBSCRIBERS_KEY);
    return { subscribers: rows, page: 1, pages: 1, total: rows.length };
  }
  if (resource === "admin" && id === "customers" && sub && method === "put") return { _id: sub, blocked: Boolean(body.blocked) };
  if (resource === "auth") {
    if (id === "register") pendingName = String(body.name || "").trim();
    if (id === "register") return { needsVerification: true, email: String(body.email || "").toLowerCase(), resendIn: 30 };
    if (id === "resend-otp" || id === "forgot-password" || (id === "login-otp" && !sub)) return { message: "Code sent", resendIn: 30 };
    if (id === "verify-email" || id === "reset-password" || (id === "login-otp" && sub === "verify")) {
      if (body.code !== "123456") fail(400, "Incorrect code. In demo mode the code is 123456.");
      return account(body.email);
    }
    if (id === "login") return account(body.email);
    // Demo "Continue with Google": signs in a fictional Google user, no real Google call is made.
    if (id === "google") {
      profile = {
        _id: "demo-google",
        name: "Aarav Sharma",
        email: "aarav.sharma@example.com",
        phone: "",
        isAdmin: false,
        emailVerified: true,
        googleLinked: true,
        hasPassword: false,
        avatar: DEMO_AVATAR,
      };
      return profile;
    }
    if (id === "me") return profile;
  }
  if (resource === "account") {
    // Invite-friends card on the Nest Coins tab (fictional numbers).
    if (id === "referral") return { code: "DEMO7K2M", bonus: 100, invited: 2, rewarded: 1, earned: 100 };
    if (id === "profile") return Object.assign(profile || account(), body);
    if (id === "password") {
      if ((body.newPassword || "").length < 8) fail(400, "Password must be 8 to 72 characters long");
      return { ...(profile || account()), message: "Password changed" };
    }
    if (id === "logout-all") return { message: "Signed out" };
    if (id === "addresses") {
      if (method === "post") {
        const address = { ...body, _id: "addr-" + Date.now(), country: "India" };
        if (address.isDefault || !addresses.length) addresses = addresses.map((x) => ({ ...x, isDefault: false }));
        if (!addresses.length) address.isDefault = true;
        addresses.push(address);
      } else if (method === "put" && sub) {
        if (body.isDefault) addresses = addresses.map((x) => ({ ...x, isDefault: false }));
        addresses = addresses.map((x) => (x._id === sub ? { ...x, ...body, _id: sub, isDefault: body.isDefault || x.isDefault } : x));
      } else if (method === "delete" && sub) {
        const wasDefault = addresses.find((x) => x._id === sub)?.isDefault;
        addresses = addresses.filter((x) => x._id !== sub);
        if (wasDefault && addresses[0]) addresses[0].isDefault = true;
      }
      return { addresses: sortAddresses() };
    }
  }
  if (resource === "pincode") {
    if (!/^[1-9][0-9]{5}$/.test(id || "")) fail(400, "Enter a valid 6-digit PIN code");
    const [city, state] = PIN_AREAS[id.slice(0, 2)] || ["", ""];
    const options = deliveryOptions(id);
    return { pincode: id, serviceable: true, verified: Boolean(city), city, state, estimatedDays: options.standard.maxDays, estimatedDate: options.standard.to, standard: options.standard, express: options.express, remote: options.remote, codAvailable: options.codAvailable };
  }
  if (resource === "products" && id === "facets") {
    const scope = products.filter((p) => !config.params?.category || p.category === config.params.category);
    const counts = {};
    scope.forEach((p) => (counts[p.brand] = (counts[p.brand] || 0) + 1));
    return {
      brands: Object.entries(counts).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([name, count]) => ({ name, count })),
      minPrice: Math.min(...scope.map((p) => p.price)),
      maxPrice: Math.max(...scope.map((p) => p.price)),
    };
  }
  if (resource === "products" && id === "suggest") {
    const q = String(config.params?.q || "").toLowerCase();
    const list = products.filter((p) => [p.name, p.brand, p.category].some((v) => v.toLowerCase().includes(q)));
    const categories = [...new Set(products.map((p) => p.category))].filter((c) => c.toLowerCase().includes(q)).slice(0, 3);
    return { products: list.slice(0, 6), categories };
  }
  if (resource === "products" && sub === "related") {
    const product = products.find((p) => p._id === id);
    return { products: products.filter((p) => p._id !== id && p.category === product?.category).concat(products.filter((p) => p._id !== id && p.category !== product?.category)).slice(0, 8) };
  }
  return undefined;
}

const REVENUE = ["PAID", "PROCESSING", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"];

function demoOrderList() {
  try {
    return Object.values({
      ...JSON.parse(localStorage.getItem("shopnest_demo_orders") || "{}"),
      ...JSON.parse(localStorage.getItem("shopnest_demo_orders_v2") || "{}"),
    });
  } catch {
    return [];
  }
}

function demoOverviewOrders() {
  const orders = demoOrderList();
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const earning = orders.filter((order) => REVENUE.includes(order.status) && order.payment?.status !== "REFUNDED");
  const today = earning.filter((order) => +new Date(order.createdAt) >= +midnight);
  const mix = new Map();
  earning.forEach((order) => {
    const method = order.payment?.method || "UNKNOWN";
    const row = mix.get(method) || { method, orders: 0, value: 0 };
    row.orders += 1;
    row.value += Number(order.totalPrice) || 0;
    mix.set(method, row);
  });
  const cod = orders.filter((order) => order.payment?.method === "COD" && ["PROCESSING", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY"].includes(order.status));
  return {
    today: { sales: today.reduce((sum, order) => sum + (Number(order.totalPrice) || 0), 0), orders: today.length },
    toFulfil: orders.filter((order) => ["PAID", "PROCESSING", "PACKED"].includes(order.status)).length,
    codPending: { amount: cod.reduce((sum, order) => sum + (Number(order.totalPrice) || 0), 0), orders: cod.length },
    paymentMix: [...mix.values()].sort((a, b) => b.value - a.value),
    returnsPending: orders.filter((order) => ["REQUESTED", "APPROVED"].includes(order.returnRequest?.status)).length,
  };
}

export default async function demo(config) {
  const url = new URL(config.url, "http://demo.invalid");
  const [, , resource, id, sub] = url.pathname.split("/");
  const body = JSON.parse(config.data || "{}");
  const { search = "", category, page = 1, limit = 8 } = config.params || {};
  const handled = extra(config, resource, id, sub, body);
  if (handled !== undefined) return { data: handled, config, status: 200, headers: {}, statusText: "OK" };
  let data;
  if (resource === "admin" && id === "analytics") {
    data = {
      metrics: { totalSales: 0, totalOrders: 0, averageOrderValue: 0, totalCustomers: 0 },
      trend: [],
      topProducts: [],
      categories: [],
      overview: {
        ...demoOverviewOrders(),
        lowStock: products.filter((p) => p.stock > 0 && p.stock <= 5).slice(0, 6),
        unreadMessages: readList(MESSAGES_KEY).filter((row) => !row.read).length,
        subscribers: readList(SUBSCRIBERS_KEY).length,
      },
    };
  } else if (resource === "admin" && id === "inventory") {
    if (config.method === "put" && sub) {
      const product = products.find((p) => p._id === sub);
      if (product) product.stock = Number(body.stock);
    }
    data = { threshold: 5, lowStockCount: 0, outOfStockCount: 0, products: products.map((p) => ({ ...p, lowStock: p.stock <= 5, outOfStock: p.stock <= 0, variants: p.variants || [] })) };
  } else if (resource === "admin" && id === "customers") {
    data = { customers: [], page: 1, pages: 1, total: 0 };
  } else if (resource === "wishlist") {
    if (config.method === "post" && id) {
      const product = products.find((p) => p._id === id);
      if (product && !wishlist.some((p) => p._id === id)) wishlist.push(product);
    }
    if (config.method === "delete" && id) wishlist = wishlist.filter((p) => p._id !== id);
    data = { products: wishlist };
  } else if (resource === "recent") {
    if (id) {
      const product = products.find((p) => p._id === id);
      if (product) recent = [product, ...recent.filter((p) => p._id !== id)].slice(0, 12);
    }
    if (id === "sync") {
      const ids = body.productIds || [];
      recent = ids.map((productId) => products.find((p) => p._id === productId)).filter(Boolean);
    }
    data = { products: recent };
  } else if (resource === "coupons" && id === "validate") {
    const code = String(body.code || "").toUpperCase();
    if (code !== "WELCOME10") throw Object.assign(new Error("Coupon not found"), { response: { status: 404 } });
    const subtotal = Number(body.subtotal || 0);
    if (subtotal < 500) throw Object.assign(new Error("Minimum order value is ₹500"), { response: { status: 400 } });
    data = { code, type: "PERCENT", value: 10, discount: Math.min(subtotal * 0.1, 2000) };
  } else if (resource === "auth" && id === "login" && body.email?.trim().toLowerCase() === "admin@example.com")
    data = { name:"Demo admin", _id:"demo-admin", isAdmin:true }
  else if (resource === "auth") data = { name: "Demo shopper", _id: "demo" };
  else if (resource === "cart") {
    let cart = readList(CART_KEY);
    const key = id || body.productId;
    const variantSku = String(body.variantSku ?? url.searchParams.get("variantSku") ?? config.params?.variantSku ?? "");
    const matches = (line) => line.productId === key && (line.variantSku || "") === variantSku;
    if (config.method === "delete") {
      cart = id ? cart.filter((line) => !matches(line)) : [];
      writeList(CART_KEY, cart);
    } else if (config.method === "post" || config.method === "put") {
      const product = products.find((p) => p._id === key);
      if (!product) fail(404, "Product not found");
      const variant = product.variants?.find((v) => v.sku === variantSku);
      if ((product.variants?.length && !variant) || (variantSku && !variant)) fail(400, "Choose a valid product option");
      const old = cart.find(matches);
      const requested = Number(body.qty);
      const qty = requested + (config.method === "post" ? old?.qty || 0 : 0);
      const stock = Number(variant?.stock ?? product.stock);
      if (!Number.isInteger(requested) || requested < 1 || qty > stock) fail(400, "Invalid quantity or not enough stock");
      if (config.method === "put" && !old) fail(404, "Cart item not found");
      if (old) old.qty = qty;
      else cart.push({ productId: key, qty, variantSku });
      writeList(CART_KEY, cart);
    }
    data = { items: cart.flatMap((line) => {
      const product = products.find((p) => p._id === line.productId);
      if (!product) return [];
      const variant = product.variants?.find((v) => v.sku === line.variantSku);
      return [{ product, qty: line.qty, variantSku: line.variantSku, variantName: variant?.name || "" }];
    }) };
  } else if (sub === "reviews") {
    const list = (reviews[id] ??= [
      {
        name: "Maya",
        comment: "Arrived on time and matches the description.",
        rating: 5,
      },
      { name: "Arun", comment: "Good value.", rating: 4 },
    ]);
    if (config.method === "post")
      list.unshift({ ...body, name: "Demo shopper" });
    data = { reviews: list };
  } else if (id) data = products.find((p) => p._id === id);
  else {
    const q = config.params || {};
    const brands = String(q.brand || "").split(",").filter(Boolean);
    const ids = String(q.ids || "").split(",").filter(Boolean);
    const term = search.toLowerCase();
    const sorters = {
      priceAsc: (x, y) => x.price - y.price,
      priceDesc: (x, y) => y.price - x.price,
      rating: (x, y) => y.rating - x.rating || y.numReviews - x.numReviews,
      popularity: (x, y) => y.numReviews - x.numReviews || y.rating - x.rating,
      discount: (x, y) => (1 - y.price / (y.mrp || y.price)) - (1 - x.price / (x.mrp || x.price)),
      newest: (x, y) => Number(y._id) - Number(x._id),
    };
    const list = products.filter(
      (p) =>
        (!category || p.category === category) &&
        (!ids.length || ids.includes(p._id)) &&
        (!brands.length || brands.includes(p.brand)) &&
        (!q.tag || (p.tags || []).includes(q.tag)) &&
        (q.minPrice === undefined || p.price >= Number(q.minPrice)) &&
        (q.maxPrice === undefined || p.price <= Number(q.maxPrice)) &&
        (q.rating === undefined || p.rating >= Number(q.rating)) &&
        (q.inStock !== "true" || p.stock > 0) &&
        [p.name, p.brand, p.category, p.description].some((v) => v.toLowerCase().includes(term)),
    ).sort(sorters[q.sort] || sorters.newest);
    data = {
      products: list.slice((page - 1) * limit, page * limit),
      pages: Math.max(1, Math.ceil(list.length / limit)),
      total: list.length,
    };
  }
  if (!data)
    throw Object.assign(new Error("Not found"), { response: { status: 404 } });
  return { data, config, status: 200, headers: {}, statusText: "OK" };
}
