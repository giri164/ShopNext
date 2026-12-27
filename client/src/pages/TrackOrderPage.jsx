/**
 * Track an order without signing in: order number plus the email or phone used at checkout.
 */
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PackageSearch, Truck } from "lucide-react";
import { trackByContact, trackOrder } from "../api/orders";
import OrderTimeline from "../components/OrderTimeline";
import { useAuth } from "../context/AuthContext";
import { formatDateTime, formatWindow } from "../utils/delivery";
import { statusMeta } from "../utils/orderStatus";
import { formatPrice, getErrorMessage } from "../utils/helpers";

const isObjectId = (value) => /^[a-f0-9]{24}$/i.test(value);

export default function TrackOrder() {
  const { id: routeId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [orderNo, setOrderNo] = useState("");
  const [contact, setContact] = useState("");
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(routeId));

  useEffect(() => {
    if (!routeId) return undefined;
    const controller = new AbortController();
    trackOrder(routeId, controller.signal)
      .then((data) => { setOrder(data); setLoading(false); })
      .catch((err) => {
        if (err.name !== "CanceledError") setError(getErrorMessage(err, "Order not found."));
        setLoading(false);
      });
    return () => controller.abort();
  }, [routeId]);

  async function handleSubmit(e) {
    e.preventDefault();
    const ref = orderNo.trim();
    if (!ref) return setError("Enter your order number.");
    if (isObjectId(ref)) {
      setError("");
      setOrder(null);
      setLoading(true);
      navigate(`/track-order/${ref}`);
      return;
    }
    if (!/^SN\d{8}$/i.test(ref)) return setError("Order numbers look like SN12345678.");
    if (!contact.trim()) return setError("Enter the email or phone number used for the order.");
    setError("");
    setLoading(true);
    setOrder(null);
    try {
      setOrder(await trackByContact(ref.toUpperCase(), contact.trim()));
    } catch (err) {
      setError(getErrorMessage(err, "We could not find an order matching those details."));
    } finally {
      setLoading(false);
    }
  }

  const status = order && statusMeta(order.status);
  const eta = order?.payment?.razorpayMode !== "test" && order?.delivery?.to && !["CANCELLED", "EXPIRED", "DELIVERED"].includes(order.status) ? formatWindow(order.delivery) : "";

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-3xl font-black text-secondary">Track your order</h1>
      <p className="mt-2 text-muted">
        {routeId ? "Live status for your order." : "Enter your order number and the email or phone number you used at checkout."}
      </p>

      {!routeId && (
        <form onSubmit={handleSubmit} noValidate className="detail-card mt-6 grid gap-4 rounded-3xl p-5 sm:p-6">
          <label className="field-label">Order number
            <input value={orderNo} onChange={(e) => { setOrderNo(e.target.value.toUpperCase()); setError(""); }} placeholder="SN12345678" aria-label="Order number" className="field font-mono" autoComplete="off" />
          </label>
          <label className="field-label">Email or phone number
            <input value={contact} onChange={(e) => { setContact(e.target.value); setError(""); }} placeholder="you@example.com or 9876543210" aria-label="Email or phone number" className="field" autoComplete="off" />
          </label>
          <button type="submit" disabled={loading} className="btn-3d flex w-fit items-center gap-2 rounded-2xl px-6 py-3 text-sm font-black text-white disabled:opacity-60">
            <PackageSearch size={17} /> {loading ? "Looking…" : "Track order"}
          </button>
          {user && <p className="text-xs text-muted">Signed in? <Link to="/orders" className="font-bold text-primary hover:underline">See all your orders</Link> without entering details.</p>}
        </form>
      )}

      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-red-700">{error}</p>}

      {loading && (
        <div role="status" className="mt-5 animate-pulse rounded-xl bg-white p-6 shadow-card">
          <div className="h-5 w-1/3 rounded bg-slate-200" />
          <div className="mt-5 h-24 rounded bg-slate-100" />
        </div>
      )}

      {order && (
        <section className="detail-card mt-6 rounded-3xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-muted">Order</p>
              <p className="font-mono text-lg font-black text-secondary">{order.orderNo || `#${order.id}`}</p>
              <p className="text-xs text-muted">Placed {formatDateTime(order.createdAt)}</p>
            </div>
            <strong className={`rounded-full px-4 py-2 text-sm ${status.cls}`}>{status.label}</strong>
          </div>
          {order.payment?.razorpayMode === "test" && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">TEST ORDER · No real payment or shipment.</p>}
          {eta && (
            <p className="mt-4 flex items-center gap-2 rounded-xl bg-violet-50 px-3 py-2 text-sm font-semibold text-secondary">
              <Truck size={16} className="text-primary" /> Expected {eta}
            </p>
          )}
          <div className="mt-6"><OrderTimeline order={order} /></div>
          {order.items?.length > 0 && (
            <ul className="mt-6 divide-y divide-violet-50 border-t border-violet-100 text-sm">
              {order.items.map((item, index) => (
                <li key={item.id + String(index)} className="flex justify-between gap-3 py-2.5">
                  <span className="min-w-0 truncate text-secondary">{item.name} <span className="text-muted">× {item.quantity}</span></span>
                  <span className="font-semibold">{formatPrice(item.price * item.quantity)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
