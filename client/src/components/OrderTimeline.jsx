/**
 * Vertical order timeline (placed, confirmed, packed, shipped, out for delivery, delivered) with times.
 */
import { Check, XCircle } from "lucide-react";
import { formatDateTime } from "../utils/delivery";
import { timelineState } from "../utils/orderStatus";

export default function OrderTimeline({ order, showLog = true }) {
  const { steps, closed } = timelineState(order);
  const log = [...(order.statusHistory || [])].reverse();
  return (
    <div>
      {closed && (
        <div role="status" className="mb-4 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-secondary">
          <XCircle size={20} className="mt-0.5 shrink-0 text-slate-500" />
          <div>
            <p className="font-bold">{order.status === "EXPIRED" ? "This order expired" : "This order was cancelled"}</p>
            {order.cancelReason && <p className="text-muted">Reason: {order.cancelReason}</p>}
            {order.payment?.status === "REFUNDED" && <p className="font-semibold text-sky-700">Your refund has been initiated. Banks usually take 5–7 working days.</p>}
          </div>
        </div>
      )}
      {!closed && (
        <ol className="timeline" aria-label="Order progress">
          {steps.map((step) => (
            <li key={step.key} className={`${step.done ? "is-done" : ""} ${step.current ? "is-current" : ""}`} aria-current={step.current ? "step" : undefined}>
              <span className="timeline-dot">{step.done && <Check size={12} strokeWidth={3} />}</span>
              <div>
                <p className="font-bold text-secondary">{step.label}</p>
                {step.done && step.at && <p className="text-xs text-muted">{formatDateTime(step.at)}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
      {showLog && log.length > 0 && (
        <details className="mt-4 rounded-2xl bg-violet-50/60 px-4 py-3" open={closed}>
          <summary className="cursor-pointer text-sm font-extrabold text-primary">Activity log</summary>
          <ul className="mt-3 space-y-2.5 text-sm">
            {log.map((entry, index) => (
              <li key={`${entry.status}-${entry.at}-${index}`}>
                <p className="font-semibold text-secondary">{entry.note || entry.status.replaceAll("_", " ")}</p>
                <p className="text-xs text-muted">{formatDateTime(entry.at)}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
