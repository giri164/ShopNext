/**
 * Price breakdown (subtotal, coupon, coins, gift wrap, delivery, COD fee, total) used in checkout, payment and the bag.
 */
import { formatPrice } from "../utils/helpers";

export default function PriceSummary({ subtotal, shipping, total, discount = 0, couponCode = "", codFee = 0, expressLabel = false, coinDiscount = 0, giftFee = 0 }) {
  const rows = [
    ["Subtotal", formatPrice(subtotal)],
    ...(discount > 0 ? [["Coupon" + (couponCode ? " " + couponCode : ""), "− " + formatPrice(discount), "text-success"]] : []),
    ...(coinDiscount > 0 ? [["Nest Coins", "− " + formatPrice(coinDiscount), "text-success"]] : []),
    [expressLabel ? "Express delivery" : "Delivery", shipping === 0 ? "Free" : formatPrice(shipping), shipping === 0 ? "text-success" : ""],
    ...(giftFee > 0 ? [["Gift wrap", formatPrice(giftFee)]] : []),
    ...(codFee > 0 ? [["Cash on Delivery fee", formatPrice(codFee)]] : []),
  ];
  return (
    <div className="text-sm">
      {rows.map(([label, value, tone]) => (
        <div className="flex justify-between py-1.5" key={label}>
          <span className="text-muted">{label}</span>
          <span className={`font-semibold ${tone || "text-secondary"}`}>{value}</span>
        </div>
      ))}
      <div className="mt-2 flex justify-between border-t border-violet-100 pt-3 text-base font-black text-secondary">
        <span>Total</span>
        <span>{formatPrice(total)}</span>
      </div>
    </div>
  );
}
