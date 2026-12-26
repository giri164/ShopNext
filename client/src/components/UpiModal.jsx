/**
 * NestPay sandbox UPI dialog: enter a UPI ID, send the request, wait for approval (5-minute timer), approve or decline. Simulated; no money moves.
 */
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Clock, Loader2, ShieldCheck, Smartphone, X, XCircle } from "lucide-react";
import { getUpi, respondUpi, startUpi, verifyVpa } from "../api/orders";
import useCountdown from "../hooks/useCountdown";
import { formatPrice, getErrorMessage } from "../utils/helpers";

const TEST_IDS = [
  ["demo@okaxis", "Succeeds"],
  ["priya@ybl", "Succeeds"],
  ["fail@nestpay", "Bank declines"],
];

const clock = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

export default function UpiModal({ open, order, onClose, onPaid }) {
  const ref = useRef(null);
  const [stage, setStage] = useState("enter");
  const [vpa, setVpa] = useState("");
  const [verified, setVerified] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [request, setRequest] = useState(null);
  const remaining = useCountdown(stage === "waiting" ? request?.expiresAt && +new Date(request.expiresAt) : 0);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const finish = (view) => {
    if (view.status === "SUCCESS" || view.orderStatus === "PAID") {
      setStage("success");
      setRequest((current) => ({ ...current, ...view }));
      return true;
    }
    if (view.status === "FAILED" || view.status === "EXPIRED") {
      setStage("failed");
      setError(view.failureReason || "The payment could not be completed.");
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (stage !== "waiting") return undefined;
    let active = true;
    const timer = setInterval(() => {
      getUpi(order.id)
        .then((view) => active && finish(view))
        .catch(() => {});
    }, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [stage, order.id]);

  useEffect(() => {
    if (stage === "waiting" && request && remaining === 0) {
      getUpi(order.id)
        .then((view) => {
          if (!finish(view)) {
            setStage("failed");
            setError("The payment request timed out");
          }
        })
        .catch(() => {
          setStage("failed");
          setError("The payment request timed out");
        });
    }
  }, [remaining, stage, request, order.id]);

  function reset() {
    setStage("enter");
    setError("");
    setRequest(null);
    setVerified(null);
  }

  async function verify(value = vpa) {
    setBusy("verify");
    setError("");
    try {
      const result = await verifyVpa(value);
      if (!result.valid) {
        setVerified(null);
        setError(result.message || "Enter a valid UPI ID");
        return null;
      }
      setVpa(result.vpa);
      setVerified(result);
      return result;
    } catch (err) {
      setVerified(null);
      setError(getErrorMessage(err, "Couldn't verify this UPI ID."));
      return null;
    } finally {
      setBusy("");
    }
  }

  async function send(event) {
    event.preventDefault();
    const checked = verified?.vpa === vpa.trim().toLowerCase() ? verified : await verify();
    if (!checked) return;
    setBusy("send");
    setError("");
    try {
      const view = await startUpi(order.id, checked.vpa);
      setRequest(view);
      setStage("waiting");
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't send the payment request."));
    } finally {
      setBusy("");
    }
  }

  async function answer(action) {
    setBusy(action);
    try {
      const view = await respondUpi(order.id, action);
      if (!finish(view)) setError("Still waiting for the bank. Try again in a moment.");
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't complete the payment."));
    } finally {
      setBusy("");
    }
  }

  function close() {
    if (stage === "success") {
      onPaid(request);
      return;
    }
    if (busy) return;
    reset();
    onClose();
  }

  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); close(); }} className="upi-dialog m-auto w-[min(94vw,440px)] rounded-3xl p-0 backdrop:bg-black/50">
      <div className="p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.16em] text-primary"><ShieldCheck size={14} /> NestPay sandbox</p>
            <h2 className="mt-1 text-xl font-black text-secondary">Pay {formatPrice(order.total)} with UPI</h2>
          </div>
          <button type="button" onClick={close} aria-label="Close UPI payment" className="rounded-xl p-1.5 text-muted hover:bg-violet-50"><X size={18} /></button>
        </div>
        <p className="mt-1 text-xs text-muted">Test environment. No real money moves. Use a fictional UPI ID.</p>

        {stage === "enter" && (
          <form onSubmit={send} className="mt-5" noValidate>
            <label htmlFor="upi-id" className="text-sm font-bold text-secondary">UPI ID</label>
            <div className="mt-2 flex gap-2">
              <input id="upi-id" value={vpa} onChange={(e) => { setVpa(e.target.value.trim().toLowerCase()); setVerified(null); setError(""); }} placeholder="name@okaxis" autoComplete="off" autoCapitalize="none" spellCheck={false} className="field min-w-0 flex-1" />
              <button type="button" onClick={() => verify()} disabled={busy !== "" || !vpa} className="rounded-xl bg-violet-100 px-4 text-sm font-extrabold text-primary hover:bg-violet-200 disabled:opacity-50">{busy === "verify" ? "…" : "Verify"}</button>
            </div>
            {verified && <p role="status" className="mt-2 flex items-center gap-1.5 text-sm font-bold text-success"><CheckCircle2 size={16} /> Verified · {verified.app}</p>}
            {error && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{error}</p>}
            <div className="mt-4">
              <p className="text-xs font-bold text-muted">Try a test ID</p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {TEST_IDS.map(([id, note]) => (
                  <button key={id} type="button" onClick={() => { setVpa(id); setVerified(null); setError(""); verify(id); }} className="rounded-full border border-violet-200 bg-white px-3 py-1 text-xs font-bold text-primary hover:bg-violet-50">{id} <span className="font-medium text-muted">· {note}</span></button>
                ))}
              </div>
            </div>
            <button type="submit" disabled={busy !== "" || !vpa} className="btn-3d mt-5 flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-black text-white disabled:opacity-60">
              {busy === "send" ? <><Loader2 size={16} className="animate-spin" /> Sending request…</> : `Send payment request`}
            </button>
          </form>
        )}

        {stage === "waiting" && request && (
          <div className="mt-5" aria-live="polite">
            <div className="flex items-center justify-between rounded-2xl bg-violet-50 px-4 py-3">
              <span className="flex items-center gap-2 text-sm font-bold text-secondary"><Clock size={16} className="text-primary" /> Waiting for approval</span>
              <span role="timer" className="font-mono text-lg font-black tabular-nums text-primary">{clock(remaining)}</span>
            </div>
            <p className="mt-3 text-sm text-muted">We sent a request to <b className="text-secondary">{request.vpa}</b> ({request.app}). Approve it in your UPI app to finish.</p>

            <div className="phone-sim mt-4" aria-label="Simulated UPI app">
              <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-violet-200"><Smartphone size={13} /> {request.app || "UPI app"} · simulated</p>
              <p className="mt-3 text-sm text-violet-100">ShopNest is requesting</p>
              <p className="text-3xl font-black text-white">{formatPrice(order.total)}</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => answer("decline")} disabled={busy !== ""} className="rounded-xl bg-white/15 px-3 py-2.5 text-sm font-extrabold text-white hover:bg-white/25 disabled:opacity-60">Decline</button>
                <button type="button" onClick={() => answer("approve")} disabled={busy !== ""} className="rounded-xl bg-white px-3 py-2.5 text-sm font-extrabold text-primary hover:bg-violet-50 disabled:opacity-60">{busy === "approve" ? "Paying…" : "Approve"}</button>
              </div>
            </div>
            {error && <p role="alert" className="mt-3 text-sm font-semibold text-danger">{error}</p>}
          </div>
        )}

        {stage === "success" && (
          <div className="mt-6 grid justify-items-center gap-2 text-center" role="status">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-success"><CheckCircle2 size={34} /></span>
            <p className="text-lg font-black text-secondary">Payment received</p>
            <p className="text-sm text-muted">Transaction <b className="font-mono text-secondary">{request?.transactionId}</b></p>
            <button type="button" onClick={close} className="btn-3d mt-3 w-full rounded-2xl px-5 py-3 text-sm font-black text-white">View my order</button>
          </div>
        )}

        {stage === "failed" && (
          <div className="mt-6 grid justify-items-center gap-2 text-center" role="alert">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-rose-100 text-danger"><XCircle size={34} /></span>
            <p className="text-lg font-black text-secondary">Payment not completed</p>
            <p className="text-sm text-muted">{error}</p>
            <p className="text-xs text-muted">Your order is still on hold. You can try again or pick another method.</p>
            <div className="mt-3 grid w-full grid-cols-2 gap-2">
              <button type="button" onClick={reset} className="btn-3d rounded-2xl px-4 py-3 text-sm font-black text-white">Try again</button>
              <button type="button" onClick={close} className="rounded-2xl border border-violet-200 bg-white px-4 py-3 text-sm font-extrabold text-primary hover:bg-violet-50">Other methods</button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
