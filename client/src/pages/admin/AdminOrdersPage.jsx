/**
 * Admin: find orders by status, payment, method, returns or date; move an order through its statuses with notes; decide returns; export CSV.
 */
import { useEffect, useState } from "react";
import { AlertCircle, Download, RefreshCw, Search } from "lucide-react";
import { exportOrders, message, orders, transition } from "./service";
import { NEXT_STATUSES, CANCELLABLE, decideReturn } from "../../api/orders";
import { RETURN_META } from "../../components/ReturnPanel";
import CancelDialog from "../../components/CancelDialog";
import Pagination from "../../components/Pagination";
import { formatDateTime } from "../../utils/delivery";
import { PAYMENT_STATUS_META, paymentLabel, statusMeta } from "../../utils/orderStatus";
import { formatPrice } from "../../utils/helpers";

const STATUSES = ["PENDING_PAYMENT", "PAYMENT_FAILED", "PAID", "PROCESSING", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED", "EXPIRED"];
const NEXT_LABEL = {
  PROCESSING: "Confirm order",
  PACKED: "Mark packed",
  SHIPPED: "Mark shipped",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Mark delivered",
};
const EMPTY = { search: "", status: "", method: "", paymentStatus: "", returnStatus: "", start: "", end: "" };
const RETURN_FILTERS = [
  ["REQUESTED", "Needs review"],
  ["APPROVED", "Approved"],
  ["REFUNDED", "Refunded"],
  ["REJECTED", "Declined"],
  ["ANY", "All returns"],
];
const RETURN_ACTIONS = {
  APPROVE: { label: "Approve return", done: "approved", title: "Approve this return", hint: "The customer is told to expect a pickup. Refund it once the items reach you.", required: false },
  REJECT: { label: "Decline return", done: "declined", title: "Decline this return", hint: "Tell the customer why. They see this note on their order.", required: true },
  REFUND: { label: "Mark refunded", done: "marked as refunded", title: "Refund this return", hint: "Payment is marked refunded, stock is added back and any Nest Coins are adjusted.", required: false },
};

export default function AdminOrdersPage() {
  const [filters, setFilters] = useState(EMPTY);
  const [page, go] = useState(1);
  const [data, set] = useState(null);
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [notice, say] = useState("");
  const [rev, reload] = useState(0);
  const [pending, setPending] = useState(null);
  const [noteText, setNoteText] = useState("");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [returnAction, setReturnAction] = useState(null);
  const [returnNote, setReturnNote] = useState("");

  const change = (key) => (event) => {
    setFilters((current) => ({ ...current, [key]: event.target.value }));
    go(1);
    say("");
  };

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      orders(filters, page)
        .then((d) => {
          if (active) {
            set(d);
            fail("");
          }
        })
        .catch((e) => {
          if (active) fail(message(e));
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filters, page, rev]);

  async function confirmUpdate() {
    if (!pending) return;
    lock(true);
    fail("");
    say("");
    try {
      await transition(pending.order.id, pending.next, noteText.trim());
      say(`Order ${pending.order.orderNo || pending.order.id} updated to ${pending.next.replaceAll("_", " ")}`);
      setPending(null);
      setNoteText("");
      reload((n) => n + 1);
    } catch (e) {
      fail(message(e));
    } finally {
      lock(false);
    }
  }

  async function confirmReturn() {
    if (!returnAction) return;
    lock(true);
    fail("");
    say("");
    try {
      await decideReturn(returnAction.order.id, returnAction.decision, returnNote.trim());
      say(`Return for ${returnAction.order.orderNo || returnAction.order.id} ${RETURN_ACTIONS[returnAction.decision].done}`);
      setReturnAction(null);
      setReturnNote("");
      reload((n) => n + 1);
    } catch (e) {
      fail(message(e));
    } finally {
      lock(false);
    }
  }

  async function confirmCancel(reason) {
    lock(true);
    fail("");
    try {
      await transition(cancelTarget.id, "CANCELLED", reason);
      say(`Order ${cancelTarget.orderNo || cancelTarget.id} cancelled`);
      reload((n) => n + 1);
    } catch (e) {
      fail(message(e));
    } finally {
      lock(false);
      setCancelTarget(null);
    }
  }

  async function download() {
    lock(true);
    fail("");
    try {
      await exportOrders(filters);
    } catch (e) {
      fail(message(e));
    } finally {
      lock(false);
    }
  }

  return (
    <>
      <div className="admin-page-header">
        <div>
          <p className="admin-eyebrow">Fulfilment</p>
          <h1>Order management</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={download}>
            <Download size={15} className="mr-1 inline" /> Export CSV
          </button>
          <button type="button" disabled={busy} onClick={() => reload((n) => n + 1)}>
            <RefreshCw size={15} className="mr-1 inline" /> Refresh
          </button>
        </div>
      </div>

      <div className="admin-order-filters">
        <label className="admin-search">
          <Search size={17} />
          <span className="sr-only">Search orders</span>
          <input type="search" value={filters.search} onChange={change("search")} placeholder="Order no, customer or phone" />
        </label>
        <label>
          Status
          <select value={filters.status} onChange={change("status")}>
            <option value="">All orders</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s.replaceAll("_", " ")}</option>
            ))}
          </select>
        </label>
        <label>
          Method
          <select value={filters.method} onChange={change("method")}>
            <option value="">Any method</option>
            {["RAZORPAY", "UPI", "CARD", "COD"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Payment
          <select value={filters.paymentStatus} onChange={change("paymentStatus")}>
            <option value="">Any payment status</option>
            {Object.keys(PAYMENT_STATUS_META).map((s) => (
              <option key={s} value={s}>{PAYMENT_STATUS_META[s].label}</option>
            ))}
          </select>
        </label>
        <label>
          Returns
          <select value={filters.returnStatus} onChange={change("returnStatus")}>
            <option value="">Any</option>
            {RETURN_FILTERS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          From
          <input type="date" value={filters.start} onChange={change("start")} />
        </label>
        <label>
          To
          <input type="date" value={filters.end} onChange={change("end")} />
        </label>
      </div>

      {error && (
        <p role="alert" className="admin-alert">
          <AlertCircle size={18} />
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="admin-notice">{notice}</p>
      )}
      {!data ? (
        !error && <div className="admin-table-skeleton" />
      ) : !data.orders.length ? (
        <p className="admin-empty">No matching orders.</p>
      ) : (
        data.orders.map((o) => {
          const a = o.shippingAddress || {};
          const status = statusMeta(o.status);
          const pay = PAYMENT_STATUS_META[o.payment?.status];
          const next = o.payment?.razorpayMode === "test" ? [] : (NEXT_STATUSES[o.status] || []);
          return (
            <article key={o.id}>
              <div className="row">
                <strong className="font-mono">{o.orderNo || "#" + o.id}</strong>
                <span className="flex flex-wrap items-center gap-2">
                  {pay && (
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${pay.cls}`}>
                      {o.payment.method === "COD" && o.payment.status === "PENDING" ? "COD due" : pay.label}
                    </span>
                  )}
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${status.cls}`}>{status.label}</span>
                </span>
              </div>
              {o.payment?.razorpayMode === "test" && <p className="my-2 rounded-lg bg-amber-50 p-2 text-sm font-bold text-amber-900">TEST ORDER — do not fulfill. No real money received. Cancel to return stock.</p>}
              <p className="my-2 text-sm text-slate-500">
                {formatDateTime(o.createdAt)} · {o.user?.name || a.fullName || "Customer"} {o.user?.email && `(${o.user.email})`}
                {o.delivery?.method === "EXPRESS" && <b className="ml-2 text-fuchsia-700">EXPRESS</b>}
              </p>
              <p className="text-sm">{[a.address, a.city, a.postalCode, a.phone].filter(Boolean).join(", ")}</p>
              <ul className="my-3 text-sm">
                {o.items.map((i, index) => (
                  <li key={i.id + String(index)}>{i.name} × {i.quantity}</li>
                ))}
              </ul>
              {o.cancelReason && <p className="text-sm text-slate-500">Cancel reason: {o.cancelReason}</p>}
              {o.giftWrap && <p className="text-sm text-slate-500">Gift wrap{o.giftMessage ? `: "${o.giftMessage}"` : ""}</p>}
              {(o.coinsUsed > 0 || o.coinsEarned > 0) && (
                <p className="text-sm text-slate-500">
                  Nest Coins: {o.coinsUsed > 0 && `${o.coinsUsed} used (−${formatPrice(o.coinDiscount || o.coinsUsed)})`}{o.coinsUsed > 0 && o.coinsEarned > 0 && " · "}{o.coinsEarned > 0 && `${o.coinsEarned} earned`}
                </p>
              )}
              {o.returnRequest?.status && (
                <div className="admin-return">
                  <div className="row">
                    <strong>Return request</strong>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${RETURN_META[o.returnRequest.status].cls}`}>{RETURN_META[o.returnRequest.status].label}</span>
                  </div>
                  <p className="text-sm">{o.returnRequest.reason}{o.returnRequest.note && `: ${o.returnRequest.note}`}</p>
                  {o.returnRequest.adminNote && <p className="text-sm text-slate-500">Your note: {o.returnRequest.adminNote}</p>}
                  <p className="text-xs text-slate-500">Requested {formatDateTime(o.returnRequest.requestedAt)}</p>
                  <div className="flex flex-wrap gap-2">
                    {o.returnRequest.status === "REQUESTED" && (
                      <>
                        <button type="button" className="primary" disabled={busy} onClick={() => { setReturnAction({ order: o, decision: "APPROVE" }); setReturnNote(""); }}>{RETURN_ACTIONS.APPROVE.label}</button>
                        <button type="button" className="remove" disabled={busy} onClick={() => { setReturnAction({ order: o, decision: "REJECT" }); setReturnNote(""); }}>{RETURN_ACTIONS.REJECT.label}</button>
                      </>
                    )}
                    {o.returnRequest.status === "APPROVED" && (
                      <button type="button" className="primary" disabled={busy} onClick={() => { setReturnAction({ order: o, decision: "REFUND" }); setReturnNote(""); }}>{RETURN_ACTIONS.REFUND.label}</button>
                    )}
                  </div>
                </div>
              )}
              <div className="row">
                <b>{formatPrice(o.total)} · {paymentLabel(o)}</b>
                <div className="flex flex-wrap gap-2">
                  {next.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="primary"
                      disabled={busy}
                      onClick={() => {
                        setPending({ order: o, next: s });
                        setNoteText("");
                      }}
                    >
                      {NEXT_LABEL[s] || s}
                    </button>
                  ))}
                  {CANCELLABLE.includes(o.status) && (
                    <button type="button" className="remove" disabled={busy} onClick={() => setCancelTarget(o)}>
                      Cancel order
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })
      )}
      <Pagination page={page} totalPages={data?.pages || 0} onChange={go} />

      {pending && (
        <div className="drawer-root" role="presentation">
          <button type="button" aria-label="Close" className="drawer-backdrop" onClick={() => !busy && setPending(null)} tabIndex={-1} />
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Update order status"
            className="admin-modal"
            onSubmit={(e) => {
              e.preventDefault();
              confirmUpdate();
            }}
          >
            <h2>{NEXT_LABEL[pending.next] || pending.next}</h2>
            <p className="text-sm text-slate-500">
              Order {pending.order.orderNo || pending.order.id} moves to <b>{pending.next.replaceAll("_", " ")}</b>. The customer sees your note on their tracking page.
            </p>
            <label>
              Note for the customer (optional)
              <input
                value={noteText}
                onChange={(e) => setNoteText(e.target.value.slice(0, 200))}
                placeholder={pending.next === "SHIPPED" ? "Courier name and tracking number" : "Add a short update"}
              />
            </label>
            <div className="flex gap-2">
              <button type="submit" className="primary" disabled={busy}>
                {busy ? "Saving…" : "Update status"}
              </button>
              <button type="button" disabled={busy} onClick={() => setPending(null)}>
                Close
              </button>
            </div>
          </form>
        </div>
      )}
      {returnAction && (
        <div className="drawer-root" role="presentation">
          <button type="button" aria-label="Close" className="drawer-backdrop" onClick={() => !busy && setReturnAction(null)} tabIndex={-1} />
          <form
            role="dialog"
            aria-modal="true"
            aria-label={RETURN_ACTIONS[returnAction.decision].title}
            className="admin-modal"
            onSubmit={(e) => {
              e.preventDefault();
              confirmReturn();
            }}
          >
            <h2>{RETURN_ACTIONS[returnAction.decision].title}</h2>
            <p className="text-sm text-slate-500">Order {returnAction.order.orderNo || returnAction.order.id}. {RETURN_ACTIONS[returnAction.decision].hint}</p>
            <label>
              {RETURN_ACTIONS[returnAction.decision].required ? "Note for the customer" : "Note for the customer (optional)"}
              <input value={returnNote} onChange={(e) => setReturnNote(e.target.value.slice(0, 300))} required={RETURN_ACTIONS[returnAction.decision].required} placeholder="Add a short note" />
            </label>
            <div className="flex gap-2">
              <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : RETURN_ACTIONS[returnAction.decision].label}</button>
              <button type="button" disabled={busy} onClick={() => setReturnAction(null)}>Close</button>
            </div>
          </form>
        </div>
      )}
      <CancelDialog open={Boolean(cancelTarget)} order={cancelTarget} loading={busy} onCancel={() => setCancelTarget(null)} onConfirm={confirmCancel} />
    </>
  );
}
