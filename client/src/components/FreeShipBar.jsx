/**
 * Progress bar towards free delivery ('Add Rs 120 more').
 */
import { Truck } from "lucide-react";
import { formatPrice } from "../utils/helpers";

export default function FreeShipBar({ subtotal, min, freeShipping = false }) {
  if (!subtotal) return null;
  const done = freeShipping || subtotal >= min;
  const pct = done ? 100 : Math.min(100, Math.round((subtotal / min) * 100));
  return (
    <div className="shipbar" role="status">
      <p className="flex items-center gap-2 text-sm font-bold text-secondary">
        <Truck size={16} className={done ? "text-success" : "text-primary"} />
        {done ? (
          <span className="text-success">Yay! You get free standard delivery</span>
        ) : (
          <span>
            Add <b className="text-primary">{formatPrice(min - subtotal)}</b> more for free delivery
          </span>
        )}
      </p>
      <div className="shipbar-track" aria-hidden="true">
        <i style={{ width: pct + "%" }} className={done ? "shipbar-done" : ""} />
      </div>
    </div>
  );
}
