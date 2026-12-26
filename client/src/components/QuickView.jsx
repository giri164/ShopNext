/**
 * Dialog opened from a product card: pick an option and quantity and add to the bag without leaving the listing.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Loader2, Minus, Plus, ShoppingBag, X } from "lucide-react";
import api from "../api/axios";
import ProductImage from "./ProductImage";
import StarRating from "./StarRating";
import { useCart } from "../context/CartContext";
import { compactCount, discountOf, productId } from "../utils/catalog";
import { formatPrice, getErrorMessage, getProductImage, getProductStock } from "../utils/helpers";

export default function QuickView({ product, onClose }) {
  const { addToCart, openDrawer } = useCart();
  const id = String(productId(product));
  const panelRef = useRef(null);
  const [detail, setDetail] = useState(null);
  const [variant, setVariant] = useState("");
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .get(`/api/products/${id}`)
      .then(({ data }) => {
        if (!active) return;
        const found = data.product ?? data;
        setDetail(found);
        const first = found.variants?.find((v) => Number(v.stock) > 0);
        if (first) setVariant(first.sku);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const p = detail || product;
  const variants = p.variants || [];
  const chosen = variants.find((v) => v.sku === variant);
  const stock = variants.length ? Number(chosen?.stock || 0) : getProductStock(p);
  const off = discountOf(p);
  const rating = Number(p.rating) || 0;

  async function add() {
    if (variants.length && !chosen) {
      setError("Please choose an option");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await addToCart(id, qty, variant || undefined);
      onClose();
      openDrawer();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't add this item."));
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="drawer-root quick-root" role="presentation">
      <button type="button" aria-label="Close quick view" className="drawer-backdrop" onClick={onClose} tabIndex={-1} />
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Quick view: ${p.name}`} className="quick-panel">
        <button type="button" aria-label="Close" onClick={onClose} className="quick-close"><X size={18} /></button>
        <div className="quick-media">
          <ProductImage src={getProductImage(p)} alt={p.name} iconSize={90} />
        </div>
        <div className="quick-body">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-primary">{p.brand}</span>
          <h2 className="mt-1 text-xl font-black leading-snug text-secondary">{p.name}</h2>
          {rating > 0 && (
            <div className="mt-2 flex items-center gap-2 text-sm text-muted">
              <StarRating value={rating} /> <b className="text-secondary">{rating.toFixed(1)}</b> <span>({compactCount(p.numReviews)})</span>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-baseline gap-x-3">
            <strong className="text-2xl font-black text-secondary">{formatPrice(p.price)}</strong>
            {off > 0 && (
              <>
                <span className="text-sm text-muted line-through">{formatPrice(p.mrp)}</span>
                <span className="text-sm font-extrabold text-emerald-600">{off}% off</span>
              </>
            )}
          </div>
          {p.description && <p className="mt-3 line-clamp-3 text-sm leading-6 text-muted">{p.description}</p>}

          {variants.length > 0 && (
            <div className="mt-4" role="group" aria-label="Choose an option">
              <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Option</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {variants.map((v) => {
                  const label = v.name || [v.color, v.size].filter(Boolean).join(" / ") || v.sku;
                  const empty = Number(v.stock || 0) <= 0;
                  return (
                    <button key={v.sku} type="button" disabled={empty} aria-pressed={variant === v.sku} onClick={() => { setVariant(v.sku); setQty(1); setError(""); }} className={`quick-option ${variant === v.sku ? "is-active" : ""}`}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-5 flex items-center gap-3">
            <div className="stepper" aria-label="Quantity">
              <button type="button" aria-label="Decrease quantity" disabled={qty <= 1} onClick={() => setQty((value) => value - 1)}><Minus size={14} /></button>
              <span aria-live="polite">{qty}</span>
              <button type="button" aria-label="Increase quantity" disabled={qty >= Math.min(stock, 10)} onClick={() => setQty((value) => value + 1)}><Plus size={14} /></button>
            </div>
            <button type="button" onClick={add} disabled={busy || stock <= 0} className="buy-btn flex flex-1 items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-extrabold text-white disabled:opacity-60">
              {busy ? <Loader2 size={17} className="animate-spin" /> : <ShoppingBag size={17} />}
              {stock <= 0 ? "Sold out" : "Add to Bag"}
            </button>
          </div>
          {error && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{error}</p>}
          <Link to={`/product/${id}`} onClick={onClose} className="mt-4 inline-block text-sm font-bold text-primary hover:underline">View full details</Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}
