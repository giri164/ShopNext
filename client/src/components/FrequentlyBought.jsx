/**
 * 'Frequently bought together' bundle on the product page: this product plus up to two related ones with a combined price and one Add all button. Suggestions come from related products, not purchase history.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Plus, ShoppingBag } from "lucide-react";
import api from "../api/axios";
import ProductImage from "./ProductImage";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { productId } from "../utils/catalog";
import { formatPrice, getErrorMessage, getProductImage, getProductStock } from "../utils/helpers";

export default function FrequentlyBought({ product }) {
  const id = String(productId(product));
  const { addToCart, openDrawer } = useCart();
  const { notify } = useToast();
  const [others, setOthers] = useState([]);
  const [skipped, setSkipped] = useState(() => new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get(`/api/products/${id}/related`)
      .then(({ data }) => {
        if (!active) return;
        const pool = (data.products || []).filter((p) => String(productId(p)) !== id && !p.variants?.length && getProductStock(p) > 0);
        setOthers(pool.slice(0, 2));
      })
      .catch(() => active && setOthers([]));
    return () => { active = false; };
  }, [id]);

  const hasVariants = Boolean(product.variants?.length);
  if (!others.length || hasVariants || getProductStock(product) <= 0) return null;

  const items = [product, ...others];
  const chosen = items.filter((p) => !skipped.has(String(productId(p))));
  const total = chosen.reduce((sum, p) => sum + Number(p.price), 0);

  function toggle(pid) {
    setSkipped((current) => {
      const next = new Set(current);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });
  }

  async function addAll() {
    setBusy(true);
    try {
      for (const p of chosen) await addToCart(String(productId(p)), 1);
      notify(`${chosen.length} items added to your bag`);
      openDrawer();
    } catch (err) {
      notify(getErrorMessage(err, "Couldn't add these items."), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="fbt mt-10" aria-labelledby="fbt-heading">
      <h2 id="fbt-heading" className="text-xl font-extrabold text-secondary">Frequently bought together</h2>
      <div className="fbt-row">
        {items.map((p, index) => {
          const pid = String(productId(p));
          const on = !skipped.has(pid);
          return (
            <div key={pid} className="fbt-item">
              {index > 0 && <Plus size={22} className="fbt-plus" aria-hidden="true" />}
              <label className={`fbt-card ${on ? "is-on" : ""}`}>
                <input type="checkbox" checked={on} onChange={() => toggle(pid)} disabled={index === 0} aria-label={`Include ${p.name}`} />
                <span className="fbt-img"><ProductImage src={getProductImage(p)} alt="" iconSize={32} /></span>
                <span className="fbt-name">{index === 0 ? "This item" : <Link to={`/product/${pid}`}>{p.name}</Link>}</span>
                <b>{formatPrice(p.price)}</b>
              </label>
            </div>
          );
        })}
        <div className="fbt-total">
          <p className="text-xs font-semibold text-muted">{chosen.length} {chosen.length === 1 ? "item" : "items"} selected</p>
          <p className="text-2xl font-black text-secondary">{formatPrice(total)}</p>
          <button type="button" disabled={busy || chosen.length < 2} onClick={addAll} className="buy-btn mt-2 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-60">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <ShoppingBag size={16} />} Add {chosen.length} to bag
          </button>
        </div>
      </div>
    </section>
  );
}
