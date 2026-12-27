/**
 * Printable tax invoice for an order (use the browser's Print or Save as PDF).
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, Printer } from "lucide-react";
import { getOrder } from "../api/orders";
import { formatDateTime } from "../utils/delivery";
import { paymentLabel } from "../utils/orderStatus";
import { formatPrice, getErrorMessage } from "../utils/helpers";

export default function InvoicePage() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getOrder(id)
      .then((data) => active && setOrder(data))
      .catch((err) => active && setError(getErrorMessage(err, "Couldn't load this invoice.")));
    return () => {
      active = false;
    };
  }, [id]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-red-700"><AlertCircle size={18} /> {error}</p>
        <Link to="/orders" className="mt-4 block font-bold text-primary">← My orders</Link>
      </div>
    );
  }
  if (!order) return <div className="mx-auto max-w-3xl animate-pulse px-4 py-10"><div className="h-96 rounded-2xl bg-white shadow-card" /></div>;

  if (order.payment?.razorpayMode === "test") return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <p className="rounded-xl bg-amber-50 p-4 text-amber-900">This is a Razorpay test order, not a financial transaction. No tax invoice is available.</p>
      <Link to={`/orders/${order.id}`} className="mt-4 block font-bold text-primary">← Order details</Link>
    </div>
  );
  const a = order.shippingAddress || {};
  const number = order.orderNo || String(order.id).slice(-8).toUpperCase();
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="no-print mb-4 flex items-center justify-between">
        <Link to={`/orders/${order.id}`} className="font-bold text-primary">← Order details</Link>
        <button type="button" onClick={() => window.print()} className="btn-3d flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black text-white"><Printer size={16} /> Print or save as PDF</button>
      </div>
      <article className="invoice rounded-2xl bg-white p-8 shadow-card" aria-label={`Invoice ${number}`}>
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <p className="text-2xl font-black text-secondary">Shop<span className="text-primary">Nest</span></p>
            <p className="text-xs text-muted">Tax invoice / bill of supply</p>
          </div>
          <dl className="text-right text-sm">
            <div><dt className="inline text-muted">Invoice no. </dt><dd className="inline font-mono font-bold">{number}</dd></div>
            <div><dt className="inline text-muted">Date </dt><dd className="inline font-semibold">{formatDateTime(order.payment?.paidAt || order.createdAt)}</dd></div>
            <div><dt className="inline text-muted">Payment </dt><dd className="inline font-semibold">{paymentLabel(order)}</dd></div>
          </dl>
        </header>

        <section className="mt-6 grid gap-6 text-sm sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-muted">Billed and shipped to</h2>
            <p className="mt-1 font-bold text-secondary">{a.fullName}</p>
            <p className="text-secondary">{[a.address, a.landmark, a.city, a.state, a.postalCode].filter(Boolean).join(", ")}</p>
            {a.phone && <p className="text-muted">Phone {a.phone}</p>}
          </div>
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-muted">Delivery</h2>
            <p className="mt-1 font-semibold text-secondary">{order.delivery?.method === "EXPRESS" ? "Express" : "Standard"} delivery</p>
            {order.payment?.transactionId && <p className="break-all text-muted">Transaction {order.payment.transactionId}</p>}
          </div>
        </section>

        <table className="mt-8 w-full text-sm">
          <thead>
            <tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wider text-muted">
              <th className="py-2 pr-2 font-extrabold">Item</th>
              <th className="py-2 text-right font-extrabold">Qty</th>
              <th className="py-2 text-right font-extrabold">Rate</th>
              <th className="py-2 text-right font-extrabold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item, index) => (
              <tr key={item.id + String(index)} className="border-b border-slate-100">
                <td className="py-3 pr-2 font-semibold text-secondary">{item.name}{item.variantName && <span className="block text-xs font-normal text-muted">{item.variantName}</span>}</td>
                <td className="py-3 text-right">{item.quantity}</td>
                <td className="py-3 text-right">{formatPrice(item.price)}</td>
                <td className="py-3 text-right font-semibold">{formatPrice(item.price * item.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto mt-6 max-w-xs space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatPrice(order.subtotal)}</dd></div>
          {order.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount {order.couponCode && `(${order.couponCode})`}</dt><dd>− {formatPrice(order.discount)}</dd></div>}
          {order.coinDiscount > 0 && <div className="flex justify-between"><dt className="text-muted">Nest Coins ({order.coinsUsed})</dt><dd>− {formatPrice(order.coinDiscount)}</dd></div>}
          <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd>{order.shipping ? formatPrice(order.shipping) : "Free"}</dd></div>
          {order.giftFee > 0 && <div className="flex justify-between"><dt className="text-muted">Gift wrap</dt><dd>{formatPrice(order.giftFee)}</dd></div>}
          {order.codFee > 0 && <div className="flex justify-between"><dt className="text-muted">COD fee</dt><dd>{formatPrice(order.codFee)}</dd></div>}
          <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-black text-secondary"><dt>Total</dt><dd>{formatPrice(order.total)}</dd></div>
        </dl>

        <p className="mt-10 border-t border-slate-200 pt-4 text-center text-xs text-muted">This is a computer-generated invoice and needs no signature. Prices include all applicable taxes.</p>
      </article>
    </div>
  );
}
