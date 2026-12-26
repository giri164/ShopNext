/**
 * Demo mode only: a small coupon book kept in the browser (localStorage), so
 * coupons can be validated, used and shown in the admin screen without a server.
 */
const KEY = "shopnest_demo_coupons_v1";

const SEED = [
  { _id: "dc1", code: "WELCOME10", type: "PERCENT", value: 10, minOrderValue: 500, maxDiscount: 2000, usageLimit: 100, usedCount: 0, active: true, isPublic: true, description: "10% off your order, up to ₹2,000", expiresAt: null },
  { _id: "dc2", code: "FLAT100", type: "FIXED", value: 100, minOrderValue: 999, maxDiscount: null, usageLimit: null, usedCount: 0, active: true, isPublic: true, description: "₹100 off on orders above ₹999", expiresAt: null },
  { _id: "dc3", code: "SHOPNEST20", type: "PERCENT", value: 20, minOrderValue: 2999, maxDiscount: 1000, usageLimit: null, usedCount: 0, active: true, isPublic: true, description: "20% off up to ₹1,000 on orders above ₹2,999", expiresAt: null },
  { _id: "dc4", code: "FREESHIP", type: "SHIP", value: 0, minOrderValue: 299, maxDiscount: null, usageLimit: null, usedCount: 0, active: true, isPublic: true, description: "Free standard shipping on orders above ₹299", expiresAt: null },
];

export function readCoupons() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return saved;
  } catch {
    localStorage.removeItem(KEY);
  }
  return SEED.map((coupon) => ({ ...coupon }));
}

export function writeCoupons(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
  return list;
}

export function describeCoupon(coupon) {
  if (coupon.description) return coupon.description;
  if (coupon.type === "SHIP") return "Free standard shipping";
  const off = coupon.type === "PERCENT" ? `${coupon.value}% off` : `₹${coupon.value} off`;
  const min = coupon.minOrderValue ? ` on orders above ₹${coupon.minOrderValue}` : "";
  return `${off}${min}`;
}

const reject = (status, message) =>
  Object.assign(new Error(message), { response: { status, data: { message } } });

export function evaluateCoupon(code, subtotal) {
  const coupon = readCoupons().find((item) => item.code === String(code || "").trim().toUpperCase());
  if (!coupon) throw reject(404, "Coupon not found");
  if (!coupon.active) throw reject(400, "This coupon is inactive");
  if (coupon.expiresAt && new Date(coupon.expiresAt) <= new Date()) throw reject(400, "This coupon has expired");
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) throw reject(400, "This coupon has reached its usage limit");
  if (subtotal < coupon.minOrderValue) throw reject(400, `Minimum order value is ₹${coupon.minOrderValue}`);
  let discount = 0;
  if (coupon.type !== "SHIP") {
    discount = coupon.type === "PERCENT" ? (subtotal * coupon.value) / 100 : coupon.value;
    if (coupon.maxDiscount != null) discount = Math.min(discount, coupon.maxDiscount);
    discount = Math.round(Math.min(discount, subtotal) * 100) / 100;
  }
  return {
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    freeShipping: coupon.type === "SHIP",
    description: describeCoupon(coupon),
    discount,
  };
}
