/**
 * Payment step after placing an order. Methods: Razorpay (when the server has keys), the NestPay sandbox UPI / card, and Cash on Delivery. A 15-minute timer shows how long the stock is held.
 */
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { isCancel } from "axios";
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  PackageX,
  QrCode,
  ShieldCheck,
  Truck,
  XCircle,
} from "lucide-react";
import {
  IS_DEMO,
  ORDER_STATUS,
  PAYMENT_WINDOW_MS,
  cancelOrder,
  confirmCod,
  createRazorpayOrder,
  getOrder,
  payOrder,
  verifyRazorpayPayment,
} from "../api/orders";
import { useConfig } from "../api/config";
import Button, { buttonClasses } from "../components/Button";
import ConfirmDialog from "../components/ConfirmDialog";
import DemoBanner from "../components/DemoBanner";
import OrderItemsList from "../components/OrderItemsList";
import PriceSummary from "../components/PriceSummary";
import StateMessage from "../components/StateMessage";
import UpiModal from "../components/UpiModal";
import { useCart } from "../context/CartContext";
import useCountdown from "../hooks/useCountdown";
import { codCheck, formatWindow } from "../utils/delivery";
import { formatPrice, getErrorMessage } from "../utils/helpers";

const PAYABLE = [ORDER_STATUS.PENDING_PAYMENT, ORDER_STATUS.PAYMENT_FAILED];
const CLOSED = [ORDER_STATUS.CANCELLED, ORDER_STATUS.EXPIRED];

function formatTime(totalSeconds) {
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function PageShell({ children }) {
  return <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">{children}</div>;
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector("script[data-razorpay]");
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", reject, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.dataset.razorpay = "true";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Couldn't load Razorpay. Check your connection."));
    document.body.appendChild(script);
  });
}

export default function Payment() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { loadCart } = useCart();
  const config = useConfig();
  const razorpayTest = config.razorpayMode === "test";

  const [order, setOrder] = useState(null);
  const [status, setStatus] = useState("loading");
  const [retryCount, setRetryCount] = useState(0);

  const [picked, setPicked] = useState("");
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [paid, setPaid] = useState("");
  const [notice, setNotice] = useState(null);
  const [upiOpen, setUpiOpen] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const payingRef = useRef(false);

  const remaining = useCountdown(order?.expiresAt);
  const payable = Boolean(order) && PAYABLE.includes(order.status);
  const expired = payable && remaining === 0;

  useEffect(() => {
    const controller = new AbortController();
    getOrder(id, controller.signal)
      .then((found) => {
        setOrder(found);
        setStatus("ready");
      })
      .catch((err) => {
        if (isCancel(err)) return;
        setStatus(err.response?.status === 404 ? "notfound" : "error");
      });
    return () => controller.abort();
  }, [id, retryCount]);

  useEffect(() => {
    if (!expired) return;
    getOrder(id)
      .then(setOrder)
      .catch(() => {});
  }, [expired, id]);

  useEffect(() => {
    if (!paid) return undefined;
    const timer = setTimeout(() => navigate(`/orders/${id}`, { replace: true }), 2200);
    return () => clearTimeout(timer);
  }, [paid, id, navigate]);

  const pin = order?.shippingAddress?.postalCode;
  const cod = order ? codCheck(order.total, pin, config) : { ok: false, reason: "" };
  const methods = [
    ...(!IS_DEMO && config.razorpay
      ? [{ id: "RAZORPAY", label: razorpayTest ? "Razorpay Test Checkout" : "Razorpay Secure Checkout", description: razorpayTest ? "Authorized testers only · No real money charged" : "UPI, cards, net banking and wallets", icon: ShieldCheck }]
      : []),
    ...(config.sandboxPayments
      ? [
          { id: "UPI", label: "UPI (NestPay sandbox)", description: "Enter a UPI ID and approve the request. Test mode, no real money.", icon: QrCode },
          { id: "CARD", label: IS_DEMO ? "Card (demo)" : "Card (sandbox)", description: "Instant simulated card payment for testing", icon: CreditCard },
        ]
      : []),
    {
      id: "COD",
      label: "Cash on Delivery",
      description: cod.ok ? `Pay by cash or UPI at your door. ${formatPrice(config.codFee)} handling fee applies.` : cod.reason,
      icon: Banknote,
      blocked: !cod.ok,
    },
  ];
  const method = methods.some((m) => m.id === picked && !m.blocked) ? picked : methods.find((m) => !m.blocked)?.id;
  const codFee = method === "COD" ? config.codFee : 0;
  const payTotal = order ? order.total - (order.codFee || 0) + codFee : 0;

  async function handlePay() {
    if (payingRef.current || expired) return;
    if (method === "UPI") {
      setNotice(null);
      setUpiOpen(true);
      return;
    }
    payingRef.current = true;
    setProcessing(true);
    setNotice(null);
    try {
      if (method === "COD") {
        await confirmCod(id);
        setPaid("COD");
        Promise.resolve(loadCart({ silent: true })).catch(() => {});
        return;
      }
      if (method === "RAZORPAY") {
        await loadRazorpay();
        const checkout = await createRazorpayOrder(id);
        await new Promise((resolve, reject) => {
          const razorpay = new window.Razorpay({
            key: checkout.keyId,
            amount: checkout.amount,
            currency: checkout.currency,
            name: checkout.mode === "test" ? "ShopNest (TEST)" : "ShopNest",
            description: `${checkout.mode === "test" ? "Test order" : "Order"} ${order.orderNo || order.id}`,
            order_id: checkout.razorpayOrderId,
            prefill: {
              name: order.shippingAddress?.fullName || "",
              contact: order.shippingAddress?.phone || "",
              email: order.shippingAddress?.email || "",
            },
            theme: { color: "#0b8683" },
            handler: async (response) => {
              try {
                await verifyRazorpayPayment(id, response);
                resolve();
              } catch (error) {
                reject(error);
              }
            },
            modal: { ondismiss: () => reject(new Error("Payment cancelled in Razorpay.")) },
          });
          razorpay.on("payment.failed", (response) => {
            reject(new Error(response?.error?.description || "Razorpay payment failed."));
          });
          razorpay.open();
        });
        setPaid(checkout.mode === "test" ? "RAZORPAY_TEST" : "ONLINE");
        Promise.resolve(loadCart({ silent: true })).catch(() => {});
        return;
      }
      await payOrder(id, { method, simulateFailure });
      setPaid("ONLINE");
      Promise.resolve(loadCart({ silent: true })).catch(() => {});
    } catch (err) {
      setSimulateFailure(false);
      setNotice({ type: "error", text: getErrorMessage(err, "Something went wrong with the payment.") });
    } finally {
      payingRef.current = false;
      setProcessing(false);
    }
  }

  function upiPaid() {
    setUpiOpen(false);
    setPaid("ONLINE");
    Promise.resolve(loadCart({ silent: true })).catch(() => {});
  }

  async function handleCancel() {
    setCancelling(true);
    try {
      await cancelOrder(id, "Cancelled at the payment step");
      setOrder((prev) => ({ ...prev, status: ORDER_STATUS.CANCELLED }));
      setNotice(null);
      Promise.resolve(loadCart({ silent: true })).catch(() => {});
    } catch (err) {
      setNotice({ type: "error", text: getErrorMessage(err, "Couldn't cancel the order.") });
    } finally {
      setCancelling(false);
      setConfirmOpen(false);
    }
  }

  if (status === "loading") {
    return (
      <PageShell>
        <div className="grid animate-pulse gap-8 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <div className="h-28 rounded-xl bg-white shadow-card" />
            <div className="h-80 rounded-xl bg-white shadow-card" />
          </div>
          <div className="h-80 rounded-xl bg-white shadow-card" />
        </div>
      </PageShell>
    );
  }

  if (status === "error") {
    return (
      <PageShell>
        <StateMessage
          icon={AlertCircle}
          iconClassName="text-danger"
          title="Couldn't load this order"
          action={<Button onClick={() => { setStatus("loading"); setRetryCount((n) => n + 1); }}>Try again</Button>}
        >
          Check your connection and give it another go.
        </StateMessage>
      </PageShell>
    );
  }

  if (status === "notfound") {
    return (
      <PageShell>
        <StateMessage
          icon={PackageX}
          title="Order not found"
          action={<Link to="/" className={buttonClasses()}>Back to Home</Link>}
        >
          We couldn't find this order. The link may be wrong.
        </StateMessage>
      </PageShell>
    );
  }

  if (paid) {
    return (
      <PageShell>
        <StateMessage
          icon={CheckCircle2}
          iconClassName="text-success"
          title={paid === "COD" ? "Order confirmed" : paid === "RAZORPAY_TEST" ? "Test payment successful" : "Payment successful"}
          action={<Link to={`/orders/${id}`} className={buttonClasses()}>View order</Link>}
        >
          {paid === "COD"
            ? `Pay ${formatPrice(payTotal)} in cash or UPI when it arrives. Your order number is ${order.orderNo || order.id}.`
            : paid === "RAZORPAY_TEST" ? "No real money was charged. This test order will not be shipped. Cancel the order after testing to release its reserved stock." : `Thanks for your order ${order.orderNo || ""}. Taking you to the order details...`}
        </StateMessage>
      </PageShell>
    );
  }

  if (!payable && !CLOSED.includes(order.status)) {
    return <Navigate to={`/orders/${id}`} replace />;
  }

  if (CLOSED.includes(order.status)) {
    return (
      <PageShell>
        <StateMessage
          icon={XCircle}
          iconClassName="text-danger"
          title="This order was cancelled"
          action={
            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <Link to="/cart" className={buttonClasses()}>Back to Cart</Link>
              <Link to="/" className={buttonClasses({ variant: "secondary" })}>Continue Shopping</Link>
            </div>
          }
        >
          The payment wasn't completed, so the items we were holding for you have been released.
        </StateMessage>
      </PageShell>
    );
  }

  const lowTime = remaining <= 120;
  const progress = Math.min(100, (remaining * 1000 * 100) / PAYMENT_WINDOW_MS);
  const buttonText = {
    COD: `Place order · Pay ${formatPrice(payTotal)} on delivery`,
    UPI: `Pay ${formatPrice(order.total)} with UPI`,
    RAZORPAY: razorpayTest ? "Run test payment" : "Pay securely",
    CARD: IS_DEMO ? "Confirm demo payment" : `Pay ${formatPrice(order.total)}`,
  }[method];

  return (
    <PageShell>
      <h1 className="mb-6 text-2xl font-bold text-secondary">Complete your payment</h1>
      <DemoBanner />

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className={`rounded-xl p-5 shadow-card sm:p-6 ${expired ? "bg-red-50" : lowTime ? "bg-amber-50" : "bg-white"}`}>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Clock size={24} className={expired || lowTime ? "text-danger" : "text-primary"} />
                <div>
                  <p className="text-sm font-medium text-secondary">{expired ? "Payment window closed" : "Time left to pay"}</p>
                  <p className="text-xs text-slate-500">
                    {expired ? "This order will be cancelled and your items released." : "Your items are held until the timer ends."}
                  </p>
                </div>
              </div>
              <p className={`font-mono text-3xl font-bold tabular-nums ${expired || lowTime ? "text-danger" : "text-secondary"}`} role="timer" aria-live="off">
                {formatTime(remaining)}
              </p>
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-200">
              <div className={`h-full rounded-full transition-all duration-1000 ease-linear ${lowTime ? "bg-danger" : "bg-primary"}`} style={{ width: `${progress}%` }} />
            </div>
          </section>

          <section className="relative rounded-xl bg-white p-5 shadow-card sm:p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold text-secondary">Choose a payment method</h2>
              <p className="text-sm text-slate-500">
                Amount to pay <span className="text-lg font-bold text-secondary">{formatPrice(payTotal)}</span>
              </p>
            </div>

            {notice && (
              <div role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-danger">
                <AlertCircle size={18} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">Payment failed</p>
                  <p>{notice.text}{!expired && " Your order is still on hold, so you can try again."}</p>
                </div>
              </div>
            )}

            <div className="mt-5 space-y-3" role="radiogroup" aria-label="Payment method">
              {methods.map(({ id: methodId, label, description, icon: Icon, blocked }) => {
                const selected = method === methodId;
                return (
                  <label
                    key={methodId}
                    className={`flex items-center gap-4 rounded-xl border p-4 transition ${blocked ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${
                      selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="method"
                      value={methodId}
                      checked={selected}
                      onChange={() => setPicked(methodId)}
                      disabled={processing || expired || blocked}
                      className="h-4 w-4 accent-primary"
                    />
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${selected ? "bg-primary text-white" : "bg-slate-100 text-slate-500"}`}>
                      <Icon size={20} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-secondary">{label}</span>
                      <span className="block text-xs text-slate-500">{description}</span>
                    </span>
                  </label>
                );
              })}
            </div>

            <p className="mt-4 text-xs text-slate-500">
              {IS_DEMO
                ? "This is a demo store. No payment provider is contacted and no money is charged."
                : method === "RAZORPAY"
                  ? razorpayTest ? "Razorpay test mode: use only test payment details. No real money will be charged and no goods will be shipped." : "Payments are securely processed by Razorpay. You may pay with UPI, card, net banking or wallet."
                  : "Sandbox payments are for testing only and never charge a real account."}
            </p>

            {method === "CARD" && (
              <label className="mt-4 flex w-fit cursor-pointer items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={simulateFailure} onChange={(e) => setSimulateFailure(e.target.checked)} disabled={processing || expired} className="h-4 w-4 rounded accent-primary" />
                Simulate a payment failure
              </label>
            )}

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button onClick={handlePay} loading={processing} loadingText="Processing payment..." disabled={expired || !method} className="sm:min-w-48">
                {buttonText}
              </Button>
              <Button variant="secondary" onClick={() => setConfirmOpen(true)} disabled={processing || expired}>
                Cancel order
              </Button>
            </div>

            {processing && (
              <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-white/85">
                <Loader2 size={36} className="animate-spin text-primary" />
                <p className="font-semibold text-secondary">Processing your payment</p>
                <p className="text-sm text-slate-500">Please don't refresh or go back.</p>
              </div>
            )}
          </section>
        </div>

        <aside className="h-fit rounded-xl bg-white p-6 shadow-card lg:sticky lg:top-[calc(var(--header-h,7rem)_+_1rem)]">
          <h2 className="text-lg font-bold text-secondary">Order summary</h2>
          <p className="mt-1 break-all text-xs text-slate-500">Order {order.orderNo || order.id}</p>

          <div className="mt-5 max-h-72 overflow-y-auto pr-1">
            <OrderItemsList items={order.items} />
          </div>

          <div className="mt-5 border-t border-slate-100 pt-5">
            <PriceSummary
              subtotal={order.subtotal}
              shipping={order.shipping}
              discount={order.discount}
              couponCode={order.couponCode}
              codFee={codFee}
              total={payTotal}
              expressLabel={order.delivery?.method === "EXPRESS"}
            />
          </div>

          {order.delivery?.to && (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-violet-50 px-3 py-2.5 text-xs font-semibold text-secondary">
              <Truck size={15} className="mt-0.5 shrink-0 text-primary" />
              {order.delivery.method === "EXPRESS" ? "Express" : "Standard"} delivery · arrives {formatWindow(order.delivery)}
            </p>
          )}
        </aside>
      </div>

      {config.sandboxPayments && <UpiModal key={order.id} open={upiOpen} order={{ ...order, total: payTotal }} onClose={() => setUpiOpen(false)} onPaid={upiPaid} />}

      <ConfirmDialog
        open={confirmOpen}
        title="Cancel this order?"
        message="Your order will be cancelled and the items we're holding for you will be released."
        confirmText="Yes, cancel order"
        cancelText="Keep order"
        loading={cancelling}
        onConfirm={handleCancel}
        onCancel={() => setConfirmOpen(false)}
      />
    </PageShell>
  );
}
