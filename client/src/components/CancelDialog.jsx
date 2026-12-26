/**
 * Dialog that asks why an order is being cancelled before sending the request.
 */
import { useEffect, useRef, useState } from "react";
import Button from "./Button";

const REASONS = [
  "Ordered by mistake",
  "Found a better price elsewhere",
  "Delivery is taking too long",
  "Want to change items or address",
  "Payment problem",
  "Other",
];

export default function CancelDialog({ open, order, loading, onConfirm, onCancel }) {
  const ref = useRef(null);
  const [reason, setReason] = useState(REASONS[0]);
  const [note, setNote] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const paid = order?.payment?.status === "PAID";
  const text = reason === "Other" && note.trim() ? note.trim() : note.trim() ? `${reason}: ${note.trim()}` : reason;

  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); if (!loading) onCancel(); }} className="m-auto w-[min(94vw,420px)] rounded-3xl p-0 backdrop:bg-black/40">
      <div className="p-6">
        <h2 className="text-lg font-black text-secondary">Cancel this order?</h2>
        <p className="mt-1 text-sm text-muted">
          {paid ? "Your payment will be refunded to the original method in 5–7 working days." : "The items we are holding for you will be released."}
        </p>
        <label htmlFor="cancel-reason" className="mt-4 block text-sm font-bold text-secondary">Why are you cancelling?</label>
        <select id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="field mt-1.5">
          {REASONS.map((item) => <option key={item}>{item}</option>)}
        </select>
        <label htmlFor="cancel-note" className="mt-3 block text-sm font-bold text-secondary">Anything else? <span className="font-medium text-muted">(optional)</span></label>
        <textarea id="cancel-note" value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} rows={2} className="field mt-1.5 resize-none" />
        <div className="mt-5 flex gap-2">
          <Button loading={loading} loadingText="Cancelling…" onClick={() => onConfirm(text)} className="flex-1">Yes, cancel order</Button>
          <Button variant="secondary" disabled={loading} onClick={onCancel}>Keep order</Button>
        </div>
      </div>
    </dialog>
  );
}
