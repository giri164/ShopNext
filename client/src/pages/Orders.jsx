/**
 * My orders list and the order detail page: timeline, items, price breakup, gift note, cancel, track, invoice, buy again and the return section.
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, Check, Copy, FileText, Gift, MapPin, PackageSearch, RotateCw, Truck } from "lucide-react";
import CancelDialog from "../components/CancelDialog";
import OrderTimeline from "../components/OrderTimeline";
import OrderItemsList from "../components/OrderItemsList";
import PriceSummary from "../components/PriceSummary";
import ReturnPanel from "../components/ReturnPanel";
import ProductImage from "../components/ProductImage";
import { buttonClasses } from "../components/Button";
import { getOrder, listOrders, cancelOrder, CANCELLABLE } from "../api/orders";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { formatDateTime, formatWindow } from "../utils/delivery";
import { PAYMENT_STATUS_META, paymentLabel, statusMeta } from "../utils/orderStatus";
import { formatPrice, getErrorMessage, getProductImage } from "../utils/helpers";

const IN_TRANSIT = ["PROCESSING", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "PAID"];
const PAYABLE = ["PENDING_PAYMENT", "PAYMENT_FAILED"];
const hasInvoice = (order) => order.payment?.razorpayMode !== "test" && !PAYABLE.includes(order.status) && order.status !== "EXPIRED" && !(order.status === "CANCELLED" && order.payment?.status !== "REFUNDED");

function OrdersSkeleton() {
  return (
    <div className="mt-5 space-y-4 animate-pulse">
      {[1, 2].map((n) => (
        <div key={n} className="rounded-xl bg-white p-6 shadow-card">
          <div className="h-5 w-1/3 rounded bg-violet-100" />
          <div className="mt-4 h-20 rounded bg-violet-50" />
          <div className="mt-4 h-7 w-1/4 rounded bg-violet-100" />
        </div>
      ))}
    </div>
  );
}

function CopyNumber({ value }) {
  const { notify } = useToast();
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch {
      notify("Copy failed. Select the number and copy it manually.", "info");
    }
  }
  return (
    <button type="button" onClick={copy} aria-label={`Copy order number ${value}`} className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-2 py-1 font-mono text-xs font-bold text-primary hover:bg-violet-100">
      {value} {done ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

function PaymentChip({ order }) {
  const meta = PAYMENT_STATUS_META[order.payment?.status];
  if (!meta || (order.status === "PAID" && order.payment.status === "PAID")) return null;
  const label = order.payment.method === "COD" && order.payment.status === "PENDING" ? "Pay on delivery" : meta.label;
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${meta.cls}`}>{label}</span>;
}

export default function Orders() {
  const { id } = useParams();
  const { notify } = useToast();
  const { addToCart, openDrawer } = useCart();
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [reordering, setReordering] = useState("");

  useEffect(() => {
    let active = true;
    const request = id ? getOrder(id).then((o) => [o]) : listOrders();
    request
      .then((data) => { if (active) setRows(data); })
      .catch((e) => { if (active) setError(getErrorMessage(e, "Could not load your orders.")); });
    return () => { active = false; };
  }, [id, retry]);

  async function cancel(reason) {
    if (!target || busy) return;
    setBusy(true);
    setNotice("");
    try {
      await cancelOrder(target.id, reason);
      const fresh = await getOrder(target.id);
      setRows((prev) => prev.map((o) => (o.id === target.id ? fresh : o)));
      notify(fresh.payment?.status === "REFUNDED" ? "Order cancelled. Refund initiated." : "Order cancelled", "info");
    } catch (e) {
      setNotice(getErrorMessage(e, "Could not cancel the order."));
    } finally {
      setBusy(false);
      setTarget(null);
    }
  }

  async function buyAgain(order) {
    setReordering(order.id);
    let added = 0;
    for (const item of order.items) {
      try {
        await addToCart(item.id, item.quantity, item.variantSku);
        added += 1;
      } catch (e) {
        notify(getErrorMessage(e, `Couldn't add ${item.name}`), "error");
      }
    }
    setReordering("");
    if (added) openDrawer();
  }

  let content;
  if (error) {
    content = (
      <section role="alert" className="rounded-xl bg-white p-8 text-center shadow-card">
        <AlertCircle className="mx-auto text-danger" size={36} />
        <p className="mt-3 font-semibold text-secondary">{error}</p>
        <button type="button" onClick={() => { setError(""); setRows(null); setRetry((n) => n + 1); }} className={`${buttonClasses()} mt-5`}>Try again</button>
      </section>
    );
  } else if (!rows) {
    content = <OrdersSkeleton />;
  } else if (!rows.length) {
    content = (
      <section className="rounded-xl bg-white p-10 text-center shadow-card">
        <PackageSearch className="mx-auto text-violet-300" size={44} />
        <h2 className="mt-4 text-lg font-bold text-secondary">No orders yet</h2>
        <p className="mt-1 text-sm text-muted">When you place an order, you'll be able to track it here.</p>
        <Link className={`${buttonClasses()} mt-5`} to="/">Start shopping</Link>
      </section>
    );
  } else {
    content = rows.map((o) => {
      const status = statusMeta(o.status);
      const a = o.shippingAddress || {};
      const eta = o.payment?.razorpayMode !== "test" && o.delivery?.to && IN_TRANSIT.includes(o.status) ? formatWindow(o.delivery) : "";
      const number = o.orderNo || String(o.id).slice(-8).toUpperCase();
      return (
        <article className="mb-5 rounded-xl bg-white p-5 shadow-card sm:p-6" key={o.id} aria-label={`Order ${number}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              {id ? <span className="text-sm font-bold text-muted">Order</span> : <Link className="font-extrabold text-secondary hover:text-primary" to={"/orders/" + o.id}>Order {number}</Link>}{" "}
              {id && <CopyNumber value={number} />}
              <p className="mt-1 text-sm text-muted">Placed {formatDateTime(o.createdAt)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <PaymentChip order={o} />
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${status.cls}`}>{status.label}</span>
            </div>
          </div>

          {o.payment?.razorpayMode === "test" && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">TEST ORDER · No real money charged. No shipment. Cancel after testing to release stock.</p>}
          {eta && (
            <p className="mt-3 flex items-center gap-2 rounded-xl bg-violet-50 px-3 py-2 text-sm font-semibold text-secondary">
              <Truck size={16} className="text-primary" /> {o.delivery.method === "EXPRESS" ? "Express" : "Standard"} delivery · arriving {eta}
            </p>
          )}

          {id ? (
            <>
              <div className="mt-5"><OrderTimeline order={o} /></div>
              <ReturnPanel order={o} onChange={(updated) => setRows((prev) => prev.map((row) => (row.id === o.id ? updated : row)))} />
              <h2 className="mb-1 mt-6 text-sm font-extrabold uppercase tracking-wide text-muted">Items</h2>
              <OrderItemsList items={o.items} />
              <div className="mt-2 border-t border-violet-100 pt-3">
                <PriceSummary subtotal={o.subtotal} shipping={o.shipping} discount={o.discount} coinDiscount={o.coinDiscount || 0} giftFee={o.giftFee || 0} couponCode={o.couponCode} codFee={o.codFee} total={o.total} expressLabel={o.delivery?.method === "EXPRESS"} />
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {a.address && (
                  <p className="flex gap-2 rounded-2xl bg-violet-50/60 p-4 text-sm text-secondary">
                    <MapPin size={16} className="mt-0.5 shrink-0 text-primary" />
                    <span><strong>{a.fullName}</strong>{a.phone ? ` · ${a.phone}` : ""}<br />{[a.address, a.landmark, a.city, a.state, a.postalCode].filter(Boolean).join(", ")}</span>
                  </p>
                )}
                {o.giftWrap && (
                  <p className="flex gap-2 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 sm:col-span-2">
                    <Gift size={16} className="mt-0.5 shrink-0" />
                    <span><strong>Gift wrapped</strong>{o.giftMessage ? <><br />“{o.giftMessage}”</> : null}</span>
                  </p>
                )}
                <div className="rounded-2xl bg-violet-50/60 p-4 text-sm text-secondary">
                  <p className="font-bold">{paymentLabel(o)}</p>
                  {o.payment?.transactionId && <p className="mt-1 break-all text-xs text-muted">Txn {o.payment.transactionId}</p>}
                  {o.payment?.paidAt && <p className="text-xs text-muted">Paid {formatDateTime(o.payment.paidAt)}</p>}
                </div>
              </div>
            </>
          ) : (
            <div className="mt-4 flex items-center gap-3">
              <div className="flex -space-x-3">
                {o.items.slice(0, 4).map((item) => (
                  <span key={item.id + item.variantSku} className="h-12 w-12 overflow-hidden rounded-xl border-2 border-white bg-white p-1 shadow-card"><ProductImage src={getProductImage(item)} alt={item.name} iconSize={20} /></span>
                ))}
              </div>
              <p className="min-w-0 flex-1 truncate text-sm text-muted">{o.items.map((item) => item.name).join(", ")}</p>
              <p className="shrink-0 text-base font-black text-secondary">{formatPrice(o.total)}</p>
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            {!id && <Link className={buttonClasses()} to={"/orders/" + o.id}>View details</Link>}
            {PAYABLE.includes(o.status) && <Link className={buttonClasses()} to={"/pay/" + o.id}>Pay now</Link>}
            {!["CANCELLED", "EXPIRED", ...PAYABLE].includes(o.status) && (
              <Link className="flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold" to={"/track-order/" + o.id}><Truck size={16} /> Track order</Link>
            )}
            {hasInvoice(o) && (
              <Link className="flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold" to={`/orders/${o.id}/invoice`}><FileText size={16} /> Invoice</Link>
            )}
            <button type="button" disabled={reordering === o.id} onClick={() => buyAgain(o)} className="flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:border-primary hover:text-primary disabled:opacity-60">
              <RotateCw size={16} className={reordering === o.id ? "animate-spin" : ""} /> Buy again
            </button>
            {CANCELLABLE.includes(o.status) && (
              <button type="button" className="rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => setTarget(o)}>Cancel order</button>
            )}
          </div>
        </article>
      );
    });
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-3xl font-extrabold text-secondary">{id ? "Order details" : "My orders"}</h1>
      <CancelDialog open={!!target} order={target} loading={busy} onCancel={() => setTarget(null)} onConfirm={cancel} />
      {notice && <p role="alert" className="mb-4 text-rose-700">{notice}</p>}
      {content}
      <Link className="mt-4 block font-semibold text-primary" to={id ? "/orders" : "/"}>{id ? "← All orders" : "← Continue shopping"}</Link>
    </main>
  );
}
