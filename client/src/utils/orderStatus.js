/**
 * Order status labels and colours, the timeline steps, and payment labels.
 */
export const STATUS_META = {
  PENDING_PAYMENT: { label: "Awaiting payment", cls: "bg-amber-100 text-amber-800" },
  PAYMENT_FAILED: { label: "Payment failed", cls: "bg-rose-100 text-rose-700" },
  PAID: { label: "Paid", cls: "bg-violet-100 text-violet-800" },
  PROCESSING: { label: "Confirmed", cls: "bg-sky-100 text-sky-800" },
  PACKED: { label: "Packed", cls: "bg-cyan-100 text-cyan-800" },
  SHIPPED: { label: "Shipped", cls: "bg-indigo-100 text-indigo-800" },
  OUT_FOR_DELIVERY: { label: "Out for delivery", cls: "bg-fuchsia-100 text-fuchsia-800" },
  DELIVERED: { label: "Delivered", cls: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-200 text-slate-700" },
  EXPIRED: { label: "Expired", cls: "bg-slate-200 text-slate-700" },
};

// Label and colour classes for a status.
export const statusMeta = (status) =>
  STATUS_META[status] || { label: String(status || "").replaceAll("_", " "), cls: "bg-slate-100 text-slate-700" };

export const TIMELINE = [
  { key: "placed", label: "Order placed", statuses: ["PENDING_PAYMENT", "PAYMENT_FAILED"] },
  { key: "confirmed", label: "Confirmed", statuses: ["PAID", "PROCESSING"] },
  { key: "packed", label: "Packed", statuses: ["PACKED"] },
  { key: "shipped", label: "Shipped", statuses: ["SHIPPED"] },
  { key: "out", label: "Out for delivery", statuses: ["OUT_FOR_DELIVERY"] },
  { key: "delivered", label: "Delivered", statuses: ["DELIVERED"] },
];

// Which timeline steps are done, current or upcoming for an order.
export function timelineState(order) {
  const history = order.statusHistory?.length ? order.statusHistory : [{ status: order.status, at: order.createdAt }];
  const closed = ["CANCELLED", "EXPIRED"].includes(order.status);
  let reached = -1;
  history.forEach((entry) => {
    const index = TIMELINE.findIndex((step) => step.statuses.includes(entry.status));
    if (index > reached) reached = index;
  });
  if (!closed) {
    const current = TIMELINE.findIndex((step) => step.statuses.includes(order.status));
    if (current > reached) reached = current;
  }
  const steps = TIMELINE.map((step, index) => {
    const entry = history.find((item) => step.statuses.includes(item.status));
    const placedAt = index === 0 ? order.createdAt || entry?.at : null;
    return {
      ...step,
      done: index <= reached,
      current: !closed && index === reached && order.status !== "DELIVERED",
      at: entry?.at || placedAt || null,
    };
  });
  return { steps, closed, reached };
}

// Human text for the payment state.
export function paymentLabel(order) {
  const payment = order.payment || {};
  if (payment.method === "COD") return "Cash on Delivery";
  if (payment.method === "UPI") return payment.upi?.vpa ? `UPI (${payment.upi.vpa})` : "UPI";
  if (payment.method === "RAZORPAY") return payment.razorpayMode === "test" ? "Razorpay (TEST – no real money)" : "Razorpay";
  if (payment.method === "CARD") return "Card";
  return payment.method || "Not paid yet";
}

export const PAYMENT_STATUS_META = {
  PAID: { label: "Paid", cls: "bg-emerald-100 text-emerald-800" },
  PENDING: { label: "Pending", cls: "bg-amber-100 text-amber-800" },
  REFUNDED: { label: "Refunded", cls: "bg-sky-100 text-sky-800" },
  VOID: { label: "Not charged", cls: "bg-slate-200 text-slate-700" },
  FAILED: { label: "Failed", cls: "bg-rose-100 text-rose-700" },
};
