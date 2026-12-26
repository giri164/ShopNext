/**
 * Site footer: category and help links and the newsletter sign-up box.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Mail } from "lucide-react";
import api from "../api/axios";
import { useToast } from "../context/ToastContext";
import { getErrorMessage } from "../utils/helpers";

function Newsletter() {
  const { notify } = useToast();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post("/api/newsletter", { email, source: "footer" });
      notify(data.message || "You are subscribed.", data.alreadySubscribed ? "info" : "success");
      setEmail("");
    } catch (err) {
      notify(getErrorMessage(err, "Couldn't subscribe. Please try again."), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="newsletter" aria-label="Newsletter signup">
      <label htmlFor="newsletter-email" className="text-sm font-extrabold text-white">Get offers in your inbox</label>
      <p className="mt-1 text-xs text-violet-200">New arrivals and coupon drops. No spam, unsubscribe any time.</p>
      <div className="mt-3 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Mail size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-violet-400" />
          <input id="newsletter-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" className="w-full rounded-xl border border-white/10 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-violet-300" />
        </div>
        <button type="submit" disabled={busy} className="btn-3d shrink-0 rounded-xl px-4 text-sm font-extrabold text-white disabled:opacity-60">{busy ? "…" : "Subscribe"}</button>
      </div>
    </form>
  );
}

const SHOP = ["Makeup", "Skincare", "Haircare", "Fragrance", "Apparel", "Shoes"];

export default function Footer({ brand }) {
  return (
    <footer className="footer-3d mt-16 text-violet-200">
      <div className="mx-auto grid max-w-[1500px] gap-8 px-5 py-10 text-sm sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr_1.4fr] lg:px-8">
        <div>
          {brand}
          <p className="mt-2 max-w-xs leading-6">India's trusted marketplace for everyday shopping. Genuine products, secure payments and easy returns.</p>
        </div>
        <nav aria-label="Shop">
          <p className="mb-3 font-extrabold text-white">Shop</p>
          <ul className="space-y-2">
            {SHOP.map((name) => (
              <li key={name}><Link to={`/?category=${encodeURIComponent(name)}`} className="nav-link">{name}</Link></li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Help">
          <p className="mb-3 font-extrabold text-white">Help</p>
          <ul className="space-y-2">
            <li><Link to="/track-order" className="nav-link">Track order</Link></li>
            <li><Link to="/contact" className="nav-link">Contact &amp; FAQ</Link></li>
            <li><Link to="/policy/shipping" className="nav-link">Shipping</Link></li>
            <li><Link to="/policy/returns" className="nav-link">Returns &amp; refunds</Link></li>
            <li><Link to="/policy/cod" className="nav-link">Cash on Delivery</Link></li>
          </ul>
        </nav>
        <nav aria-label="Company">
          <p className="mb-3 font-extrabold text-white">Company</p>
          <ul className="space-y-2">
            <li><Link to="/about" className="nav-link">About us</Link></li>
            <li><Link to="/policy/privacy" className="nav-link">Privacy policy</Link></li>
            <li><Link to="/policy/terms" className="nav-link">Terms of use</Link></li>
            <li><Link to="/orders" className="nav-link">My orders</Link></li>
            <li><Link to="/wishlist" className="nav-link">Wishlist</Link></li>
          </ul>
        </nav>
        <Newsletter />
      </div>
      <div className="border-t border-white/10 px-5 py-4 text-center text-xs text-violet-300">
        © {new Date().getFullYear()} ShopNest. All prices are in Indian Rupees and include taxes.
      </div>
    </footer>
  );
}
