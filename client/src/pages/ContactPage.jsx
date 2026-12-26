/**
 * Contact us form (stored in the admin inbox) and help links.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronDown, Clock, Mail, MapPin, Send } from "lucide-react";
import api from "../api/axios";
import { useConfig } from "../api/config";
import { formatPrice, getErrorMessage } from "../utils/helpers";

const EMPTY = { name: "", email: "", subject: "", message: "" };

export default function ContactPage() {
  const config = useConfig();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");

  const set = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
    setError("");
  };

  async function submit(event) {
    event.preventDefault();
    if (form.name.trim().length < 2) return setError("Please enter your name.");
    if (form.message.trim().length < 10) return setError("Please write a short message (at least 10 characters).");
    setBusy(true);
    try {
      const { data } = await api.post("/api/contact", form);
      setSent(data.message || "Thanks for writing in.");
      setForm(EMPTY);
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't send your message. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const faqs = [
    ["How long does delivery take?", `Standard delivery takes about 2–6 working days depending on your PIN code, and up to 12 days for remote areas. Express delivery (${formatPrice(config.expressFee)}) is 1–3 working days where available. Enter your PIN code on any product page to see exact dates.`],
    ["Is delivery free?", `Standard delivery is free on orders of ${formatPrice(config.freeShippingMin)} or more. Below that it is a flat ${formatPrice(config.shippingFee)}. Some coupons also give free delivery.`],
    ["Can I pay on delivery?", `Yes. Cash on Delivery is available for orders up to ${formatPrice(config.codMax)} at PIN codes we can serve by COD. A ${formatPrice(config.codFee)} handling fee applies. A few remote PIN codes are prepaid only.`],
    ["How do I track my order?", "Open Track order from the menu and enter your order number (it starts with SN) along with the email or phone number you used at checkout. Signed-in customers can also see live status under My orders."],
    ["Can I cancel an order?", "You can cancel before it is packed, from My orders. Stock is released straight away and any online payment is refunded to the original payment method."],
    ["What is your return policy?", `Most items can be returned within ${config.returnDays} days of delivery if they are unused and in original packaging. See the returns page for the details.`],
    ["My payment failed. What now?", "Your order stays reserved for 15 minutes. Open My orders, choose the order and retry payment, or switch to another method."],
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-primary">Help centre</p>
      <h1 className="mt-1 text-3xl font-black tracking-tight text-secondary sm:text-4xl">Contact us</h1>
      <p className="mt-2 max-w-2xl text-muted">Questions about an order, a product or a payment? Send us a note and we usually reply within one working day.</p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="detail-card rounded-3xl p-6 sm:p-8" aria-labelledby="contact-title">
          <h2 id="contact-title" className="text-lg font-black text-secondary">Send a message</h2>
          {sent ? (
            <div role="status" className="mt-5 grid justify-items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800">
              <CheckCircle2 size={28} />
              <p className="font-bold">{sent}</p>
              <button type="button" onClick={() => setSent("")} className="text-sm font-bold underline">Send another message</button>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-5 grid gap-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="field-label">Your name
                  <input className="field" value={form.name} onChange={set("name")} autoComplete="name" required maxLength={100} />
                </label>
                <label className="field-label">Email
                  <input className="field" type="email" value={form.email} onChange={set("email")} autoComplete="email" required />
                </label>
              </div>
              <label className="field-label">Subject <span className="font-medium text-muted">(optional)</span>
                <input className="field" value={form.subject} onChange={set("subject")} maxLength={150} placeholder="For example: Order SN12345678" />
              </label>
              <label className="field-label">Message
                <textarea className="field min-h-36 resize-y" value={form.message} onChange={set("message")} required maxLength={2000} />
                <span className="mt-1 block text-right text-xs text-muted">{form.message.length}/2000</span>
              </label>
              {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-danger">{error}</p>}
              <button type="submit" disabled={busy} className="btn-3d inline-flex w-fit items-center gap-2 rounded-2xl px-6 py-3 text-sm font-black text-white disabled:opacity-60">
                <Send size={16} /> {busy ? "Sending…" : "Send message"}
              </button>
            </form>
          )}
        </section>

        <aside className="grid content-start gap-4">
          <div className="detail-card rounded-3xl p-6">
            <h2 className="text-lg font-black text-secondary">Quick links</h2>
            <ul className="mt-3 space-y-2.5 text-sm font-semibold">
              <li><Link to="/track-order" className="text-primary hover:underline">Track an order</Link></li>
              <li><Link to="/policy/returns" className="text-primary hover:underline">Returns &amp; refunds</Link></li>
              <li><Link to="/policy/shipping" className="text-primary hover:underline">Shipping &amp; delivery</Link></li>
              <li><Link to="/policy/cod" className="text-primary hover:underline">Cash on Delivery</Link></li>
            </ul>
          </div>
          <div className="detail-card rounded-3xl p-6 text-sm text-secondary">
            <p className="flex items-center gap-2 font-bold"><Clock size={16} className="text-primary" /> Mon–Sat, 10 am to 7 pm IST</p>
            <p className="mt-3 flex items-center gap-2 font-bold"><Mail size={16} className="text-primary" /> Replies within 1 working day</p>
            <p className="mt-3 flex items-center gap-2 font-bold"><MapPin size={16} className="text-primary" /> Delivering across India</p>
          </div>
        </aside>
      </div>

      <section className="mt-12" aria-labelledby="faq-title">
        <h2 id="faq-title" className="text-2xl font-black tracking-tight text-secondary">Frequently asked questions</h2>
        <div className="mt-5 grid gap-3">
          {faqs.map(([question, answer]) => (
            <details key={question} className="faq detail-card group rounded-2xl px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold text-secondary">
                {question}
                <ChevronDown size={18} className="shrink-0 text-primary transition group-open:rotate-180" />
              </summary>
              <p className="mt-3 text-sm leading-6 text-muted">{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
