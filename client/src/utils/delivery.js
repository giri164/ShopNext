/**
 * Delivery and price rules mirrored from the server (server/utils/delivery.js) so the
 * page can show totals instantly. The server's calculation is the one that is charged.
 */
// Fallback shop settings used until /api/config answers.
export const DEFAULTS = {
  freeShippingMin: 500,
  shippingFee: 40,
  expressFee: 99,
  codFee: 29,
  codMax: 10000,
  giftWrapFee: 49,
  returnDays: 7,
  returnReasons: [
    "Damaged or defective",
    "Wrong item received",
    "Not as described",
    "Size or fit issue",
    "Quality not as expected",
    "Changed my mind",
    "Other",
  ],
  coins: { value: 1, earnRate: 0.02, maxRedeemPct: 0.2 },
  sandboxPayments: true,
  razorpay: false,
  offers: [],
};

const NO_COD_PREFIXES = ["744", "6825"];
const METRO_PREFIXES = ["110", "400", "401", "411", "500", "560", "600", "700", "380", "122", "201"];
const RANGES = {
  remote: { standard: [8, 12], express: null },
  metro: { standard: [2, 4], express: [1, 2] },
  other: { standard: [3, 6], express: [2, 3] },
};

export function addBusinessDays(days, from = new Date()) {
  const date = new Date(from);
  let added = 0;
  while (added < days) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() !== 0) added += 1;
  }
  return date;
}

const toWindow = (range) =>
  range
    ? {
        minDays: range[0],
        maxDays: range[1],
        from: addBusinessDays(range[0]).toISOString(),
        to: addBusinessDays(range[1]).toISOString(),
      }
    : null;

// Standard and Express delivery windows for a PIN code.
export function deliveryOptions(pin) {
  const valid = typeof pin === "string" && /^[1-9]\d{5}$/.test(pin.trim());
  const code = valid ? pin.trim() : "";
  const remote = valid && NO_COD_PREFIXES.some((prefix) => code.startsWith(prefix));
  const metro = valid && !remote && METRO_PREFIXES.some((prefix) => code.startsWith(prefix));
  const ranges = RANGES[remote ? "remote" : metro ? "metro" : "other"];
  return {
    pincode: code,
    remote,
    metro,
    codAvailable: !remote,
    standard: toWindow(ranges.standard),
    express: toWindow(ranges.express),
  };
}

// Format a date as 'Tue, 23 Dec'.
const shortDate = (value) =>
  new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

// Format a delivery window as 'Arrives 23 Dec - 25 Dec'.
export function formatWindow(window) {
  if (!window?.from || !window?.to) return "";
  const from = shortDate(window.from);
  const to = shortDate(window.to);
  return from === to ? from : `${from} – ${to}`;
}

// Format a date and time for timelines and the coin ledger.
export const formatDateTime = (value) =>
  value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "";

// Delivery fee for the chosen method and subtotal.
export function shippingCharge(itemsPrice, delivery, freeShipping = false, config = DEFAULTS) {
  if (delivery === "EXPRESS") return config.expressFee;
  return freeShipping || itemsPrice >= config.freeShippingMin ? 0 : config.shippingFee;
}

// Is Cash on Delivery allowed for this amount and PIN code?
export function codCheck(amount, pin, config = DEFAULTS) {
  if (pin && deliveryOptions(pin).remote) {
    return { ok: false, reason: "Cash on Delivery is not available for this PIN code. Please pay online." };
  }
  if (amount > config.codMax) {
    return {
      ok: false,
      reason: `Cash on Delivery is available for orders up to ₹${Number(config.codMax).toLocaleString("en-IN")}. Please pay online.`,
    };
  }
  return { ok: true, reason: "" };
}

// Full price breakdown: items, discount, coins, gift wrap, delivery, COD fee, total.
export function priceOrder(
  { itemsPrice, discount = 0, coinDiscount = 0, giftFee = 0, freeShipping = false, delivery = "STANDARD", method = "", pin = "" },
  config = DEFAULTS,
) {
  const options = deliveryOptions(pin);
  if (delivery === "EXPRESS" && !options.express) {
    throw Object.assign(new Error("Express delivery is not available for this PIN code"), {
      response: { status: 400, data: { message: "Express delivery is not available for this PIN code" } },
    });
  }
  const shipping = shippingCharge(itemsPrice, delivery, freeShipping, config);
  const codFee = method === "COD" ? config.codFee : 0;
  const total = Math.round((itemsPrice - discount - coinDiscount + shipping + codFee + giftFee) * 100) / 100;
  return {
    itemsPrice,
    discount,
    coinDiscount,
    giftFee,
    shipping,
    codFee,
    total,
    options,
    window: delivery === "EXPRESS" ? options.express : options.standard,
  };
}
