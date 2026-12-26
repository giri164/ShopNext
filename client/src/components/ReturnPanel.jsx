/**
 * Return section of the order page: shows the return window, the request form and the status of an existing request.
 */
import { useEffect, useRef, useState } from "react";
import { Clock, Coins, PackageCheck, Undo2 } from "lucide-react";
import Button from "./Button";
import { requestReturn, returnWindow } from "../api/orders";
import { useConfig } from "../api/config";
import { useToast } from "../context/ToastContext";
import { formatDateTime } from "../utils/delivery";
import { formatPrice, getErrorMessage } from "../utils/helpers";

export const RETURN_META = {
  REQUESTED: { label: "Return requested", cls: "bg-amber-100 text-amber-800", text: "We are reviewing your request. You will hear from us within one working day." },
  APPROVED: { label: "Return approved", cls: "bg-sky-100 text-sky-800", text: "Your return is approved. Our courier will pick the items up and your refund follows once they reach us." },
  REJECTED: { label: "Return declined", cls: "bg-rose-100 text-rose-800", text: "We could not accept this return." },
  REFUNDED: { label: "Refunded", cls: "bg-emerald-100 text-emerald-800", text: "The items were received and your refund has been issued." },
};

function ReturnDialog({ open, loading, error, reasons, onConfirm, onClose }) {
  const ref = useRef(null);
  const [reason, setReason] = useState(reasons[0]);
  const [note, setNote] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} onCancel={(event) => { event.preventDefault(); if (!loading) onClose(); }} className="m-auto w-[min(94vw,440px)] rounded-3xl p-0 backdrop:bg-black/40">
      <div className="p-6">
        <h2 className="text-lg font-black text-secondary">Return this order</h2>
        <p className="mt-1 text-sm text-muted">Tell us what went wrong. If we approve it, we collect the items and refund you.</p>
        <label htmlFor="return-reason" className="mt-4 block text-sm font-bold text-secondary">Reason for return</label>
        <select id="return-reason" value={reason} onChange={(event) => setReason(event.target.value)} className="field mt-1.5">
          {reasons.map((item) => <option key={item}>{item}</option>)}
        </select>
        <label htmlFor="return-note" className="mt-3 block text-sm font-bold text-secondary">Details <span className="font-medium text-muted">(optional)</span></label>
        <textarea id="return-note" value={note} onChange={(event) => setNote(event.target.value.slice(0, 300))} rows={3} className="field mt-1.5 resize-none" placeholder="What happened?" />
        {error && <p role="alert" className="mt-3 text-sm font-semibold text-danger">{error}</p>}
        <div className="mt-5 flex gap-2">
          <Button loading={loading} loadingText="Sending…" onClick={() => onConfirm(reason, note)} className="flex-1">Submit return request</Button>
          <Button variant="secondary" disabled={loading} onClick={onClose}>Close</Button>
        </div>
      </div>
    </dialog>
  );
}

export default function ReturnPanel({ order, onChange }) {
  const config = useConfig();
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());
  const request = order.returnRequest;
  const windowInfo = returnWindow(order, config.returnDays);
  const daysLeft = Math.max(0, Math.ceil((windowInfo.endsAt - now) / 86400000));
  const coinLines = [
    order.coinsUsed > 0 && `Paid ${order.coinsUsed} Nest Coins (${formatPrice(order.coinDiscount || order.coinsUsed)}) of this order`,
    order.coinsEarned > 0 && `Earned ${order.coinsEarned} Nest Coins on delivery`,
  ].filter(Boolean);

  async function submit(reason, note) {
    setBusy(true);
    setError("");
    try {
      const updated = await requestReturn(order.id, { reason, note });
      setOpen(false);
      notify("Return requested. We will review it shortly.", "success");
      onChange(updated);
    } catch (err) {
      setError(getErrorMessage(err, "Could not send your return request."));
    } finally {
      setBusy(false);
    }
  }

  if (!request?.status && !windowInfo.open && !coinLines.length) return null;
  const meta = request?.status ? RETURN_META[request.status] : null;

  return (
    <div className="mt-4 grid gap-3">
      {meta && (
        <section className="rounded-2xl border border-line bg-violet-50/60 p-4 text-sm" aria-label="Return status">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-extrabold text-secondary"><Undo2 size={16} className="text-primary" /> Return</p>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${meta.cls}`}>{meta.label}</span>
          </div>
          <p className="mt-2 text-muted">{meta.text}</p>
          <dl className="mt-3 grid gap-1 text-xs text-muted">
            <div className="flex gap-2"><dt className="font-bold">Reason</dt><dd>{request.reason}</dd></div>
            {request.note && <div className="flex gap-2"><dt className="font-bold">Your note</dt><dd>{request.note}</dd></div>}
            {request.adminNote && <div className="flex gap-2"><dt className="font-bold">From us</dt><dd>{request.adminNote}</dd></div>}
            <div className="flex gap-2"><dt className="font-bold">Requested</dt><dd>{formatDateTime(request.requestedAt)}</dd></div>
            {request.status === "REFUNDED" && <div className="flex gap-2"><dt className="font-bold">Refund</dt><dd>{request.refundAmount > 0 ? formatPrice(request.refundAmount) : "No payment was collected"}</dd></div>}
          </dl>
        </section>
      )}

      {!request?.status && windowInfo.open && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-violet-50/60 p-4 text-sm">
          <div>
            <p className="flex items-center gap-2 font-extrabold text-secondary"><PackageCheck size={16} className="text-primary" /> Not happy with this order?</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Clock size={13} /> {daysLeft <= 1 ? "Last day to return" : `${daysLeft} days left to return`}</p>
          </div>
          <button type="button" onClick={() => { setError(""); setOpen(true); }} className="rounded-xl border border-primary px-4 py-2 text-sm font-bold text-primary hover:bg-violet-50">Request a return</button>
        </section>
      )}

      {coinLines.length > 0 && (
        <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
          <Coins size={16} className="mt-0.5 shrink-0" /> <span>{coinLines.join(" · ")}</span>
        </p>
      )}

      <ReturnDialog open={open} loading={busy} error={error} reasons={config.returnReasons} onConfirm={submit} onClose={() => setOpen(false)} />
    </div>
  );
}
