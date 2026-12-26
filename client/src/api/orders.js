/**
 * Order API for the website, with two implementations behind one interface:
 *   - real mode : thin wrappers over the REST endpoints in server/controllers/orderController.js
 *   - demo mode : the same functions backed by localStorage. Demo orders walk through the
 *                 same statuses, earn Nest Coins and expire like real ones, so the whole
 *                 checkout can be shown without a backend.
 * Pages only call these functions; they never need to know which mode is active.
 */
import api, { preview } from "./axios";
import { getProductImage } from "../utils/helpers";
import { DEFAULTS, codCheck, deliveryOptions, priceOrder } from "../utils/delivery";
import { checkVpa } from "../utils/upi";
import { evaluateCoupon } from "./demoCoupons";
import { earnFor, maxRedeemable } from "../utils/coins";

export const IS_DEMO = preview;
export const PAYMENT_WINDOW_MS = 900000;
export const COD_MAX_AMOUNT = DEFAULTS.codMax;
export const ORDER_STATUS = Object.fromEntries(
  "PENDING_PAYMENT PAYMENT_FAILED PAID PROCESSING PACKED SHIPPED OUT_FOR_DELIVERY DELIVERED CANCELLED EXPIRED"
    .split(" ")
    .map((status) => [status, status]),
);
export const NEXT_STATUSES = {
  PAID: ["PROCESSING"],
  PROCESSING: ["PACKED", "SHIPPED"],
  PACKED: ["SHIPPED"],
  SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
};
export const CANCELLABLE = ["PENDING_PAYMENT", "PAYMENT_FAILED", "PAID", "PROCESSING"];

const key = "shopnest_demo_orders_v2";
// Read every demo order from localStorage.
function readStoredOrders(storageKey) {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}
const readAll = () => ({
  ...readStoredOrders("shopnest_demo_orders"),
  ...readStoredOrders(key),
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reject = (status, message) =>
  Object.assign(new Error(message), { response: { status, data: { message } } });

function demoId() {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function demoOrderNo() {
  const bytes = new Uint32Array(1);
  globalThis.crypto.getRandomValues(bytes);
  return `SN${10000000 + (bytes[0] % 90000000)}`;
}

function save(order) {
  // Keep canonical totals and UI aliases consistent after a payment/status change.
  const normalized = normalizeOrder(order);
  localStorage.setItem(key, JSON.stringify({ ...readAll(), [normalized.id]: normalized }));
  return normalized;
}

const stamp = (status, note) => ({ status, at: new Date().toISOString(), note });

const coinKey = "shopnest_demo_coins_v1";
const WELCOME_COINS = 120;

// Read the demo Nest Coins balance and ledger (new demo users start with a welcome gift).
function readCoins() {
  try {
    const saved = JSON.parse(localStorage.getItem(coinKey));
    if (saved && typeof saved.coins === "number" && Array.isArray(saved.ledger)) return saved;
  } catch {
    localStorage.removeItem(coinKey);
  }
  const fresh = {
    coins: WELCOME_COINS,
    ledger: [{ type: "BONUS", amount: WELCOME_COINS, orderNo: "", note: "Welcome gift", at: new Date().toISOString() }],
  };
  localStorage.setItem(coinKey, JSON.stringify(fresh));
  return fresh;
}

// Change the demo balance and record a ledger line.
function adjustCoins(amount, type, orderNo, note) {
  if (!amount) return;
  const saved = readCoins();
  const coins = Math.max(0, saved.coins + amount);
  const entry = { type, amount, orderNo: orderNo || "", note, at: new Date().toISOString() };
  localStorage.setItem(coinKey, JSON.stringify({ coins, ledger: [...saved.ledger, entry].slice(-50) }));
}

// Nest Coins balance and history for the Account page.
export async function getCoins() {
  if (IS_DEMO) {
    const saved = readCoins();
    return { coins: saved.coins, ledger: [...saved.ledger].reverse().slice(0, 30) };
  }
  const { data } = await api.get("/api/account/coins");
  return data;
}

function refundDemoCoins(order, note) {
  if (order.coinsUsed > 0) adjustCoins(order.coinsUsed, "REFUND", order.orderNo, note);
}

function move(order, status, note, patch = {}) {
  return save({
    ...order,
    ...patch,
    status,
    statusHistory: [...(order.statusHistory || []), stamp(status, note)],
  });
}

export function normalizeOrder(raw) {
  const d = raw.order ?? raw;
  const id = d._id ?? d.id ?? d.orderNo;
  if (!id) throw Error("Missing order ID");
  const items = (d.items ?? d.orderItems ?? []).map((item, index) => {
    const product = (typeof item.product === "object" && item.product) || {};
    return {
      id: product._id ?? item.id ?? item.product ?? item._id ?? index,
      name: item.name ?? product.name,
      image: getProductImage({ ...product, name: item.name ?? product.name, image: item.image || product.image }),
      price: Number(item.price ?? product.price),
      mrp: Number(item.mrp ?? 0),
      quantity: Number(item.quantity ?? item.qty ?? 1),
      variantName: item.variantName || "",
      variantSku: item.variantSku || "",
    };
  });
  const subtotal = Number(d.itemsPrice ?? d.subtotal ?? items.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const shipping = Number(d.shippingPrice ?? d.shippingCharge ?? d.shipping ?? 0);
  const codFee = Number(d.codFee ?? 0);
  const discount = Number(d.discountPrice ?? d.discount ?? 0);
  const createdAt = +new Date(d.createdAt ?? Date.now());
  return {
    ...d,
    id,
    orderNo: d.orderNo || "",
    items,
    subtotal,
    shipping,
    codFee,
    discount,
    couponCode: d.couponCode ?? "",
    total: Number(d.totalPrice ?? d.totalAmount ?? d.total ?? subtotal + shipping + codFee - discount),
    status: String(d.status).toUpperCase(),
    statusHistory: d.statusHistory || [],
    delivery: d.delivery || { method: "STANDARD" },
    payment: d.payment || {},
    cancelReason: d.cancelReason || "",
    createdAt,
    expiresAt: +new Date(d.expiresAt ?? d.paymentExpiresAt ?? d.reservedUntil ?? createdAt + PAYMENT_WINDOW_MS),
  };
}

function load(ref) {
  const all = readAll();
  const stored = all[ref] || Object.values(all).find((entry) => entry?.orderNo === String(ref).toUpperCase());
  if (!stored?.id) throw reject(404, "Order not found");
  const order = normalizeOrder(stored);
  if (["PENDING_PAYMENT", "PAYMENT_FAILED"].includes(order.status) && Date.now() >= order.expiresAt) {
    refundDemoCoins(order, "Coins returned because the payment window expired");
    return move(order, "CANCELLED", "Cancelled because the payment window expired", {
      cancelReason: "Payment window expired",
      payment: { ...order.payment, status: "VOID" },
    });
  }
  return order;
}

export function demoOrders() {
  return Object.keys(readAll()).reverse().map(load);
}

export function demoAdvance(id, status, note = "") {
  const order = load(id);
  if (!(NEXT_STATUSES[order.status] || []).includes(status)) throw reject(400, `Cannot change status from ${order.status} to ${status}`);
  const patch = {};
  if (status === "DELIVERED" && order.payment?.method === "COD") {
    patch.payment = { ...order.payment, status: "PAID", paidAt: new Date().toISOString() };
  }
  if (status === "DELIVERED" && !order.coinsAwarded) {
    const earned = earnFor({ itemsPrice: order.itemsPrice, discount: order.discountPrice, coinDiscount: order.coinDiscount || 0 });
    patch.coinsAwarded = true;
    patch.coinsEarned = earned;
    adjustCoins(earned, "EARN", order.orderNo, "Earned on a delivered order");
  }
  const defaults = {
    PROCESSING: "Order confirmed",
    PACKED: "Packed and ready to ship",
    SHIPPED: "Shipped with our delivery partner",
    OUT_FOR_DELIVERY: "Out for delivery today",
    DELIVERED: "Delivered",
  };
  return move(order, status, note || defaults[status], patch);
}

// Create a demo order from the bag, mirroring the server's pricing rules.
function buildDemoOrder({ shippingAddress, items, couponCode, delivery, useCoins, giftWrap, giftMessage }) {
  const lines = items.map((item) => ({
    product: item.id,
    name: item.product.name,
    image: getProductImage(item.product),
    price: Number(item.product.price),
    mrp: Number(item.product.mrp || 0),
    qty: item.quantity,
    variantName: item.variantName || "",
    variantSku: item.variantSku || "",
  }));
  const itemsPrice = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  let discount = 0;
  let freeShipping = false;
  if (couponCode) {
    const result = evaluateCoupon(couponCode, itemsPrice);
    discount = result.discount;
    freeShipping = result.freeShipping;
  }
  const orderNo = demoOrderNo();
  const coinsUsed = useCoins ? maxRedeemable({ balance: readCoins().coins, itemsPrice, discount }, DEFAULTS.coins) : 0;
  if (coinsUsed > 0) adjustCoins(-coinsUsed, "REDEEM", orderNo, "Used on a new order");
  const coinDiscount = coinsUsed * DEFAULTS.coins.value;
  const giftFee = giftWrap ? DEFAULTS.giftWrapFee : 0;
  const priced = priceOrder({ itemsPrice, discount, coinDiscount, giftFee, freeShipping, delivery, pin: shippingAddress.postalCode });
  const now = Date.now();
  return {
    _id: demoId(),
    orderNo,
    coinsUsed,
    coinDiscount,
    giftWrap: Boolean(giftWrap),
    giftFee,
    giftMessage: giftWrap ? String(giftMessage || "").trim().slice(0, 200) : "",
    items: lines,
    shippingAddress,
    itemsPrice,
    discountPrice: discount,
    couponCode: couponCode || "",
    shippingPrice: priced.shipping,
    codFee: 0,
    totalPrice: priced.total,
    delivery: { method: delivery, from: priced.window?.from, to: priced.window?.to },
    status: "PENDING_PAYMENT",
    statusHistory: [stamp("PENDING_PAYMENT", "Order placed. Waiting for payment.")],
    createdAt: new Date(now).toISOString(),
    expiresAt: now + PAYMENT_WINDOW_MS,
    payment: { status: "PENDING" },
  };
}

// Place an order from the current bag.
export async function createOrder({ shippingAddress, items, couponCode, delivery = "STANDARD", useCoins = false, giftWrap = false, giftMessage = "" }) {
  if (!IS_DEMO) {
    return normalizeOrder((await api.post("/api/orders", { shippingAddress, couponCode, delivery, useCoins, giftWrap, giftMessage })).data);
  }
  const order = save(normalizeOrder(buildDemoOrder({ shippingAddress, items, couponCode, delivery, useCoins, giftWrap, giftMessage })));
  await api.delete("/api/cart");
  return order;
}

// Price the bag (delivery, coupon, coins, gift wrap) without placing an order.
export async function quoteOrder({ items = [], couponCode = "", delivery = "STANDARD", method = "", pincode = "", useCoins = false, giftWrap = false }, config = DEFAULTS) {
  if (!IS_DEMO) {
    return (await api.post("/api/orders/quote", { couponCode, delivery, method, pincode, useCoins, giftWrap })).data;
  }
  const itemsPrice = items.reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0);
  const mrpTotal = items.reduce((sum, item) => sum + Math.max(Number(item.product.mrp || 0), Number(item.product.price)) * item.quantity, 0);
  const options = deliveryOptions(pincode);
  let chosen = delivery;
  let deliveryError = "";
  if (chosen === "EXPRESS" && !options.express) {
    chosen = "STANDARD";
    deliveryError = "Express delivery is not available for this PIN code";
  }
  let discount = 0;
  let freeShipping = false;
  let couponError = "";
  let appliedCode = "";
  if (couponCode) {
    try {
      const result = evaluateCoupon(couponCode, itemsPrice);
      discount = result.discount;
      freeShipping = result.freeShipping;
      appliedCode = result.code;
    } catch (error) {
      couponError = error.response?.data?.message || error.message;
    }
  }
  const rules = config.coins || DEFAULTS.coins;
  const balance = readCoins().coins;
  const usable = maxRedeemable({ balance, itemsPrice, discount }, rules);
  const applied = useCoins ? usable : 0;
  const coinDiscount = applied * rules.value;
  const giftFee = giftWrap ? config.giftWrapFee ?? DEFAULTS.giftWrapFee : 0;
  const priced = priceOrder({ itemsPrice, discount, coinDiscount, giftFee, freeShipping, delivery: chosen, method: method === "COD" ? "COD" : "", pin: pincode }, config);
  const cod = codCheck(itemsPrice - discount - coinDiscount + priced.shipping + giftFee, pincode, config);
  return {
    itemsPrice,
    discount,
    coinDiscount,
    giftFee,
    coins: { balance, usable, applied, earn: earnFor({ itemsPrice, discount, coinDiscount }, rules), rate: rules.earnRate },
    couponCode: appliedCode,
    couponError,
    freeShipping,
    shipping: priced.shipping,
    codFee: priced.codFee,
    total: priced.total,
    delivery: chosen,
    deliveryError,
    options,
    savings: Math.round((Math.max(0, mrpTotal - itemsPrice) + discount + coinDiscount) * 100) / 100,
    freeShippingMin: config.freeShippingMin,
    freeShipRemaining: Math.max(0, config.freeShippingMin - itemsPrice),
    cod: { available: cod.ok, reason: cod.reason, fee: config.codFee, max: config.codMax },
  };
}

// Fetch one order.
export async function getOrder(id, signal) {
  return IS_DEMO ? load(id) : normalizeOrder((await api.get("/api/orders/" + id, { signal })).data);
}

// Public tracking by order number plus email or phone.
export async function trackOrder(id, signal) {
  if (IS_DEMO) return getOrder(id, signal);
  return normalizeOrder((await api.get("/api/orders/track/" + encodeURIComponent(id), { signal })).data);
}

export async function trackByContact(orderNo, contact) {
  if (IS_DEMO) {
    const order = Object.values(readAll()).find((entry) => entry.orderNo === String(orderNo).trim().toUpperCase());
    const digits = String(contact).replace(/\D/g, "").slice(-10);
    const phone = String(order?.shippingAddress?.phone || "").replace(/\D/g, "").slice(-10);
    if (!order || !((contact.includes("@") && contact.length > 4) || (digits.length === 10 && digits === phone))) {
      throw reject(404, "We could not find an order matching those details");
    }
    return load(order.id);
  }
  return normalizeOrder((await api.post("/api/orders/track", { orderNo, contact })).data);
}

// The signed-in customer's orders, newest first.
export async function listOrders() {
  if (IS_DEMO) return demoOrders();
  const { data } = await api.get("/api/orders/my");
  return (data.orders ?? data).map(normalizeOrder);
}

function payable(id) {
  const order = load(id);
  if (!["PENDING_PAYMENT", "PAYMENT_FAILED"].includes(order.status)) throw Error("Order is closed.");
  return order;
}

// Pay with the sandbox card or UPI method.
export async function payOrder(id, { method, simulateFailure }) {
  if (IS_DEMO) {
    await wait(800);
    const order = payable(id);
    if (simulateFailure) {
      move(order, "PAYMENT_FAILED", "Payment declined (simulation)");
      throw Error("Payment declined (simulation). Please retry.");
    }
    return move(order, "PAID", `Payment received via ${method}`, {
      payment: { ...order.payment, method, status: "PAID", paidAt: new Date().toISOString() },
    });
  }
  const { data } = await api.post("/api/orders/" + id + "/pay", { method, simulateFailure });
  if (data?.success === false) throw Error(data.message || "Payment failed");
  const status = data?.order?.status ?? data?.status;
  if ((status ?? (await getOrder(id)).status) !== "PAID") throw Error("Payment not confirmed. Check My Orders.");
  return data;
}

// Confirm a Cash on Delivery order.
export async function confirmCod(id) {
  if (IS_DEMO) {
    await wait(500);
    const order = payable(id);
    const check = codCheck(order.totalPrice ?? order.total, order.shippingAddress?.postalCode);
    if (!check.ok) throw Error(check.reason);
    const fee = DEFAULTS.codFee;
    return move(order, "PROCESSING", "Order confirmed. Pay on delivery.", {
      codFee: fee,
      totalPrice: (order.totalPrice ?? order.total) + fee,
      payment: { ...order.payment, method: "COD", status: "PENDING" },
    });
  }
  return (await api.post("/api/orders/" + id + "/cod")).data;
}

// Ask the server to create the Razorpay payment for an order.
export async function createRazorpayOrder(id) {
  const { data } = await api.post("/api/orders/" + id + "/razorpay/create");
  return data;
}

// Send Razorpay's payment result to the server, which checks its signature.
export async function verifyRazorpayPayment(id, payment) {
  const { data } = await api.post("/api/orders/" + id + "/razorpay/verify", payment);
  return data;
}

// Cancel an order that has not been packed yet.
export async function cancelOrder(id, reason = "") {
  if (IS_DEMO) {
    const order = load(id);
    if (!CANCELLABLE.includes(order.status)) throw reject(400, `Order cannot be cancelled when it is ${order.status}`);
    const refunded = order.payment?.status === "PAID";
    refundDemoCoins(order, "Coins returned for a cancelled order");
    return move(
      order,
      "CANCELLED",
      refunded ? "Order cancelled. Your refund has been initiated." : "Order cancelled",
      { cancelReason: reason, payment: { ...order.payment, status: refunded ? "REFUNDED" : "VOID" }, demoRefund: refunded },
    );
  }
  return (await api.post("/api/orders/" + id + "/cancel", { reason })).data;
}

function deliveredAtOf(order) {
  const entry = [...(order.statusHistory || [])].reverse().find((item) => item.status === "DELIVERED");
  return +new Date(entry?.at || order.createdAt);
}

export function returnWindow(order, days = DEFAULTS.returnDays) {
  if (order.status !== "DELIVERED" || order.returnRequest?.status) return { open: false, endsAt: 0 };
  const endsAt = deliveredAtOf(order) + days * 86400000;
  return { open: Date.now() <= endsAt, endsAt };
}

// Ask for a return (delivered orders, within the return window).
export async function requestReturn(id, { reason, note = "" }) {
  if (IS_DEMO) {
    const order = load(id);
    if (order.status !== "DELIVERED") throw reject(400, "Only delivered orders can be returned");
    if (order.returnRequest?.status) throw reject(409, "A return was already requested for this order");
    if (!returnWindow(order).open) throw reject(400, `The ${DEFAULTS.returnDays}-day return window for this order has closed`);
    if (!DEFAULTS.returnReasons.includes(reason)) throw reject(400, "Please choose a reason for the return");
    return save({
      ...order,
      returnRequest: { status: "REQUESTED", reason, note: String(note).trim().slice(0, 300), requestedAt: new Date().toISOString() },
    });
  }
  return normalizeOrder((await api.post("/api/orders/" + id + "/return", { reason, note })).data);
}

// Admin: approve, reject or refund a return.
export async function decideReturn(id, decision, adminNote = "") {
  if (!IS_DEMO) {
    return normalizeOrder((await api.put("/api/orders/" + id + "/return", { decision, adminNote })).data);
  }
  const order = load(id);
  const current = order.returnRequest?.status;
  if (!current) throw reject(400, "This order has no return request");
  const now = new Date().toISOString();
  if (decision === "REFUND") {
    if (current !== "APPROVED") throw reject(400, "Approve the return before refunding it");
    const paid = order.payment?.status === "PAID";
    if (order.coinsUsed > 0) adjustCoins(order.coinsUsed, "REFUND", order.orderNo, "Coins returned for a refunded return");
    if (order.coinsEarned > 0) {
      adjustCoins(-Math.min(order.coinsEarned, readCoins().coins), "REVERSAL", order.orderNo, "Coins earned on a returned order");
    }
    return save({
      ...order,
      payment: paid ? { ...order.payment, status: "REFUNDED" } : order.payment,
      returnRequest: { ...order.returnRequest, status: "REFUNDED", decidedAt: now, refundedAt: now, refundAmount: paid ? order.totalPrice : 0, adminNote: adminNote || order.returnRequest.adminNote || "" },
    });
  }
  if (current !== "REQUESTED") throw reject(400, `A ${current.toLowerCase()} return cannot be changed this way`);
  if (decision === "REJECT" && !adminNote.trim()) throw reject(400, "Please add a note explaining why the return was rejected");
  if (!["APPROVE", "REJECT"].includes(decision)) throw reject(400, "Decision must be APPROVE, REJECT or REFUND");
  return save({
    ...order,
    returnRequest: { ...order.returnRequest, status: decision === "APPROVE" ? "APPROVED" : "REJECTED", decidedAt: now, adminNote: adminNote.trim().slice(0, 300) },
  });
}

export async function verifyVpa(upiId) {
  if (IS_DEMO) {
    await wait(250);
    return checkVpa(upiId);
  }
  return (await api.post("/api/orders/upi/verify", { upiId })).data;
}

const UPI_WINDOW_MS = 5 * 60 * 1000;

function upiView(order) {
  const upi = order.payment?.upi || {};
  const expired = upi.status === "AWAITING_APPROVAL" && upi.expiresAt && new Date(upi.expiresAt) <= new Date();
  return {
    orderStatus: order.status,
    vpa: upi.vpa || "",
    app: upi.app || "",
    status: expired ? "EXPIRED" : upi.status || "NONE",
    expiresAt: upi.expiresAt || null,
    failureReason: expired ? "The payment request timed out" : upi.failureReason || "",
    transactionId: order.payment?.transactionId || "",
  };
}

// Start a sandbox UPI collect request.
export async function startUpi(id, upiId) {
  if (IS_DEMO) {
    await wait(400);
    const order = payable(id);
    const checked = checkVpa(upiId);
    if (!checked.valid) throw reject(400, checked.message);
    const expiresAt = new Date(Math.min(Date.now() + UPI_WINDOW_MS, order.expiresAt)).toISOString();
    const next = save({
      ...order,
      payment: { ...order.payment, upi: { vpa: checked.vpa, app: checked.app, status: "AWAITING_APPROVAL", expiresAt, failureReason: "" } },
    });
    return upiView(next);
  }
  return (await api.post("/api/orders/" + id + "/upi/collect", { upiId })).data;
}

export async function getUpi(id) {
  if (IS_DEMO) return upiView(load(id));
  return (await api.get("/api/orders/" + id + "/upi")).data;
}

// Approve or decline the sandbox UPI request.
export async function respondUpi(id, action) {
  if (IS_DEMO) {
    await wait(500);
    const order = load(id);
    const upi = order.payment?.upi;
    if (!["PENDING_PAYMENT", "PAYMENT_FAILED"].includes(order.status) || upi?.status !== "AWAITING_APPROVAL") throw reject(409, "There is no pending UPI request for this order");
    if (new Date(upi.expiresAt) <= new Date()) {
      return upiView(save({ ...order, payment: { ...order.payment, upi: { ...upi, status: "EXPIRED", failureReason: "The payment request timed out" } } }));
    }
    if (action === "decline" || /^fail/i.test(upi.vpa)) {
      const failureReason = action === "decline" ? "You declined the payment request" : "The bank declined the payment (insufficient funds)";
      return upiView(save({ ...order, payment: { ...order.payment, upi: { ...upi, status: "FAILED", failureReason } } }));
    }
    const bytes = new Uint8Array(5);
    globalThis.crypto.getRandomValues(bytes);
    const transactionId = "NP" + [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
    const paid = move(order, "PAID", `Payment received via UPI (${upi.vpa})`, {
      payment: { ...order.payment, method: "UPI", status: "PAID", transactionId, paidAt: new Date().toISOString(), upi: { ...upi, status: "SUCCESS" } },
    });
    return upiView(paid);
  }
  return (await api.post("/api/orders/" + id + "/upi/respond", { action })).data;
}
