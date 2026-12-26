/**
 * About us page.
 */
import { Link } from "react-router-dom";
import { BadgeCheck, HeartHandshake, Truck, WalletCards } from "lucide-react";
import { useConfig } from "../api/config";
import { formatPrice } from "../utils/helpers";

export default function AboutPage() {
  const config = useConfig();
  const values = [
    [BadgeCheck, "Genuine products", "We list authentic items from the brands themselves and from authorised sellers."],
    [WalletCards, "Pay your way", `UPI, cards, net banking or Cash on Delivery up to ${formatPrice(config.codMax)}.`],
    [Truck, "Delivery you can plan around", `Exact delivery dates for your PIN code, and free standard delivery over ${formatPrice(config.freeShippingMin)}.`],
    [HeartHandshake, "Easy returns", `${config.returnDays}-day returns and quick refunds when something is not right.`],
  ];
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <section className="hero-3d rounded-[32px] px-6 py-12 text-white sm:px-12">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-violet-200">About ShopNest</p>
        <h1 className="mt-2 max-w-2xl text-3xl font-black leading-tight sm:text-5xl">Everyday shopping, made simple and honest.</h1>
        <p className="mt-4 max-w-2xl text-violet-100">ShopNest brings beauty, fashion, gadgets and books into one place, with clear prices, real stock counts and delivery dates you can rely on.</p>
        <Link to="/" className="mt-7 inline-block rounded-2xl bg-white px-6 py-3 text-sm font-black text-primary shadow-lg">Start shopping</Link>
      </section>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {values.map(([Icon, title, text]) => (
          <article key={title} className="detail-card rounded-3xl p-6">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-violet-100 text-primary"><Icon size={24} /></span>
            <h2 className="mt-4 text-lg font-black text-secondary">{title}</h2>
            <p className="mt-1 text-sm leading-6 text-muted">{text}</p>
          </article>
        ))}
      </div>
      <p className="mt-8 text-center text-sm text-muted">Questions? <Link to="/contact" className="font-bold text-primary hover:underline">We are here to help</Link>.</p>
    </div>
  );
}
