/**
 * Slide-in bag: items, quantity steppers, free-delivery progress, coupon box, totals and checkout button. Works for guests; checkout needs an account.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Loader2, Minus, Plus, ShoppingBag, Tag, Trash2, X } from "lucide-react";
import ProductImage from "./ProductImage";
import FreeShipBar from "./FreeShipBar";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { useConfig } from "../api/config";
import { formatPrice, getErrorMessage, getProductImage, getProductStock } from "../utils/helpers";

const stockOf = (product, variantSku) => {
  const variant = variantSku ? product.variants?.find((v) => v.sku === variantSku) : null;
  return variant ? Number(variant.stock || 0) : getProductStock(product);
};

export default function CartDrawer() {
  const { user } = useAuth();
  const { notify } = useToast();
  const config = useConfig();
  const { items, status, subtotal, totalItems, drawerOpen, closeDrawer, updateQuantity, removeItem, coupon, couponNotice, applyCoupon, removeCoupon } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [applying, setApplying] = useState(false);
  const panelRef = useRef(null);

  useEffect(() => {
    closeDrawer();
  }, [location.pathname, closeDrawer]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (event) => event.key === "Escape" && closeDrawer();
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [drawerOpen, closeDrawer]);

  if (!drawerOpen) return null;

  const discount = coupon?.discount || 0;
  const freeShipping = Boolean(coupon?.freeShipping);

  async function run(key, action) {
    setBusy(key);
    try {
      await action();
    } catch (err) {
      notify(getErrorMessage(err, "Couldn't update your bag."), "error");
    } finally {
      setBusy("");
    }
  }

  async function submitCode(value) {
    const next = String(value || "").trim().toUpperCase();
    if (!next) return;
    setApplying(true);
    setCodeError("");
    try {
      const result = await applyCoupon(next);
      setCode("");
      notify(result.freeShipping ? `${result.code} applied: free delivery` : `${result.code} applied: you save ${formatPrice(result.discount)}`);
    } catch (err) {
      setCodeError(getErrorMessage(err, "This coupon can't be applied."));
    } finally {
      setApplying(false);
    }
  }

  function checkout() {
    closeDrawer();
    navigate("/checkout");
  }

  return (
    <div className="drawer-root" role="presentation">
      <button type="button" aria-label="Close bag" className="drawer-backdrop" onClick={closeDrawer} tabIndex={-1} />
      <aside ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Your bag" className="drawer-panel">
        <header className="flex items-center justify-between border-b border-violet-100 px-5 py-4">
          <h2 className="flex items-center gap-2 text-lg font-black text-secondary">
            <ShoppingBag size={20} className="text-primary" /> Your bag
            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-extrabold text-primary">{totalItems}</span>
          </h2>
          <button type="button" onClick={closeDrawer} aria-label="Close bag" className="rounded-xl p-2 text-muted hover:bg-violet-50 hover:text-primary">
            <X size={20} />
          </button>
        </header>

        {status === "loading" || status === "idle" ? (
          <div className="grid flex-1 place-items-center text-primary"><Loader2 className="animate-spin" /></div>
        ) : items.length === 0 ? (
          <div className="grid flex-1 place-content-center justify-items-center gap-3 px-8 text-center">
            <span className="grid h-20 w-20 place-items-center rounded-3xl bg-white shadow-[0_10px_24px_-10px_rgb(var(--shadow-rgb)/0.3),0_24px_40px_-18px_rgb(var(--shadow-rgb)/0.3)]">
              <ShoppingBag size={36} className="text-primary" />
            </span>
            <p className="text-lg font-extrabold text-secondary">Your bag is empty</p>
            <p className="text-sm text-muted">Add a few things you love and they will show up here.</p>
            <Link to="/" onClick={closeDrawer} className="btn-3d rounded-xl px-5 py-2.5 text-sm font-bold text-white">Start shopping</Link>
          </div>
        ) : (
          <>
            <div className="border-b border-violet-100 px-5 py-3">
              <FreeShipBar subtotal={subtotal - discount} min={config.freeShippingMin} freeShipping={freeShipping} />
            </div>
            <ul className="flex-1 divide-y divide-violet-50 overflow-y-auto px-5">
              {items.map(({ id, product, quantity, variantSku, variantName }) => {
                const key = id + variantSku;
                const stock = stockOf(product, variantSku);
                const problem = stock <= 0 ? "Out of stock" : quantity > stock ? `Only ${stock} left` : "";
                return (
                  <li key={key} className="flex gap-3 py-4">
                    <Link to={`/product/${id}`} onClick={closeDrawer} className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-white p-1.5 shadow-card">
                      <ProductImage src={getProductImage(product)} alt={product.name} iconSize={30} />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-primary">{product.brand}</p>
                      <Link to={`/product/${id}`} onClick={closeDrawer} className="line-clamp-2 text-sm font-bold leading-snug text-secondary hover:text-primary">{product.name}</Link>
                      {variantName && <p className="text-xs text-muted">{variantName}</p>}
                      {problem && <p className="mt-0.5 text-xs font-bold text-danger">{problem}</p>}
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="stepper" aria-label={`Quantity of ${product.name}`}>
                          <button type="button" aria-label="Decrease quantity" disabled={busy === key || quantity <= 1} onClick={() => run(key, () => updateQuantity(id, quantity - 1, variantSku))}><Minus size={14} /></button>
                          <span aria-live="polite">{quantity}</span>
                          <button type="button" aria-label="Increase quantity" disabled={busy === key || quantity >= stock} onClick={() => run(key, () => updateQuantity(id, quantity + 1, variantSku))}><Plus size={14} /></button>
                        </div>
                        <div className="flex items-center gap-2">
                          <b className="text-sm text-secondary">{formatPrice(Number(product.price) * quantity)}</b>
                          <button type="button" aria-label={`Remove ${product.name}`} disabled={busy === key} onClick={() => run(key, () => removeItem(id, variantSku))} className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-danger"><Trash2 size={16} /></button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="border-t border-violet-100 bg-white/80 px-5 py-4">
              {coupon ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-emerald-300 bg-emerald-50 px-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2 font-bold text-emerald-800"><Tag size={15} /> <span className="coupon-code">{coupon.code}</span> <span className="truncate font-medium">{coupon.freeShipping ? "Free delivery" : `You save ${formatPrice(coupon.discount)}`}</span></span>
                  <button type="button" onClick={removeCoupon} className="shrink-0 text-xs font-bold text-emerald-800 underline">Remove</button>
                </div>
              ) : (
                <form onSubmit={(e) => { e.preventDefault(); submitCode(code); }} className="flex gap-2">
                  <input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeError(""); }} placeholder="Have a coupon code?" aria-label="Coupon code" maxLength={20} className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm font-semibold uppercase outline-none focus:border-primary focus:ring-2 focus:ring-violet-200" />
                  <button type="submit" disabled={applying || !code.trim()} className="rounded-xl bg-violet-100 px-4 text-sm font-extrabold text-primary hover:bg-violet-200 disabled:opacity-50">{applying ? "…" : "Apply"}</button>
                </form>
              )}
              {codeError && <p role="alert" className="mt-1.5 text-xs font-semibold text-danger">{codeError}</p>}
              {couponNotice && !coupon && <p className="mt-1.5 text-xs font-semibold text-amber-700">{couponNotice}</p>}
              {!coupon && config.offers.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {config.offers.slice(0, 4).map((offer) => (
                    <button key={offer.code} type="button" title={offer.description} onClick={() => submitCode(offer.code)} className="coupon-code cursor-pointer hover:bg-pink-50">{offer.code}</button>
                  ))}
                </div>
              )}

              <dl className="mt-4 space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="font-bold text-secondary">{formatPrice(subtotal)}</dd></div>
                {discount > 0 && <div className="flex justify-between"><dt className="text-muted">Coupon discount</dt><dd className="font-bold text-success">− {formatPrice(discount)}</dd></div>}
                <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd className="font-bold text-secondary">{freeShipping || subtotal - discount >= config.freeShippingMin ? "Free" : formatPrice(config.shippingFee)}</dd></div>
              </dl>
              <button type="button" onClick={checkout} disabled={items.some((i) => stockOf(i.product, i.variantSku) < i.quantity)} className="btn-3d mt-4 flex w-full items-center justify-between rounded-2xl px-5 py-3.5 text-base font-black text-white disabled:opacity-50">
                <span>{user ? "Checkout" : "Sign in to checkout"}</span>
                <span>{formatPrice(subtotal - discount + (freeShipping || subtotal - discount >= config.freeShippingMin ? 0 : config.shippingFee))}</span>
              </button>
              <Link to="/cart" onClick={closeDrawer} className="mt-3 block text-center text-sm font-bold text-primary hover:underline">View full bag</Link>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
