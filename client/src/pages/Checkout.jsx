/**
 * Checkout: delivery address, delivery method, coupon, gift wrap and message, Nest Coins and the order summary. The server prices the order; this page asks for a quote after every change so the shown total is the charged total.
 */
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, Banknote, Rocket, ShoppingCart, Tag, Truck, Coins, Gift } from "lucide-react";
import { createOrder, quoteOrder } from "../api/orders";
import { useConfig } from "../api/config";
import { formatWindow } from "../utils/delivery";
import api, { preview } from "../api/axios";
import Button, { buttonClasses } from "../components/Button";
import DemoBanner from "../components/DemoBanner";
import AddressForm from "../components/AddressForm";
import { EMPTY_ADDRESS, validateAddress } from "../utils/address";
import OrderItemsList from "../components/OrderItemsList";
import PriceSummary from "../components/PriceSummary";
import StateMessage from "../components/StateMessage";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import FreeShipBar from "../components/FreeShipBar";
import {
  formatPrice,
  getCartTotals,
  getErrorMessage,
  getItemIssue,
  getProductImage,
} from "../utils/helpers";

const ADDRESS_KEY = preview ? "shopnest_demo_address" : "shopnest_address";

function readSavedAddress() {
  try {
    return JSON.parse(localStorage.getItem(ADDRESS_KEY)) ?? {};
  } catch {
    return {};
  }
}

function CheckoutSkeleton() {
  return (
    <div className="grid animate-pulse gap-8 lg:grid-cols-3">
      <div className="h-96 rounded-xl bg-white shadow-card lg:col-span-2" />
      <div className="h-80 rounded-xl bg-white shadow-card" />
    </div>
  );
}

export default function Checkout() {
  const { user } = useAuth();
  const { items, status, loadCart, coupon, couponNotice, applyCoupon, removeCoupon } = useCart();
  const config = useConfig();
  const navigate = useNavigate();

  const [form, setForm] = useState(() => ({
    ...EMPTY_ADDRESS,
    fullName: user?.name ?? "",
    phone: user?.phone ?? "",
    ...readSavedAddress(),
    label: "Home",
    isDefault: false,
  }));
  const [addresses, setAddresses] = useState(null);
  const [selectedId, setSelectedId] = useState("new");
  const [saveAddress, setSaveAddress] = useState(true);

  useEffect(() => {
    let active = true;
    api.get("/api/account/addresses")
      .then(({ data }) => {
        if (!active) return;
        const list = data.addresses || [];
        setAddresses(list);
        if (list.length) setSelectedId((list.find((a) => a.isDefault) || list[0])._id);
      })
      .catch(() => active && setAddresses([]));
    return () => { active = false; };
  }, []);

  const selectedAddress = addresses?.find((a) => a._id === selectedId);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [codeError, setCodeError] = useState("");
  const [applying, setApplying] = useState(false);
  const [delivery, setDelivery] = useState("STANDARD");
  const [useCoins, setUseCoins] = useState(false);
  const [giftWrap, setGiftWrap] = useState(false);
  const [giftMessage, setGiftMessage] = useState("");
  const [quote, setQuote] = useState({ key: "", data: null });

  const pin = (selectedAddress?.postalCode || form.postalCode || "").trim();
  const validPin = /^[1-9]\d{5}$/.test(pin) ? pin : "";
  const couponCode = coupon?.code || "";
  const quoteKey = [items.map((i) => i.id + i.variantSku + i.quantity).join("|"), couponCode, delivery, validPin, useCoins, giftWrap].join("#");

  useEffect(() => {
    if (status !== "ready" || !items.length) return undefined;
    let active = true;
    quoteOrder({ items, couponCode, delivery, pincode: validPin, useCoins, giftWrap }, config)
      .then((data) => {
        if (!active) return;
        setQuote({ key: quoteKey, data });
        if (data.delivery && data.delivery !== delivery) setDelivery(data.delivery);
      })
      .catch(() => active && setQuote({ key: quoteKey, data: null }));
    return () => {
      active = false;
    };
  }, [quoteKey, status, items, couponCode, delivery, validPin, useCoins, giftWrap, config]);

  function validateForm() {
    return selectedAddress ? {} : validateAddress(form);
  }

  async function submitCode(value) {
    const next = String(value || "").trim().toUpperCase();
    if (!next) {
      setCodeError("Enter a coupon code.");
      return;
    }
    setApplying(true);
    setCodeError("");
    try {
      await applyCoupon(next);
      setCodeInput("");
    } catch (err) {
      setCodeError(getErrorMessage(err, "Coupon could not be applied."));
    } finally {
      setApplying(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;

    const newErrors = validateForm();
    setErrors(newErrors);
    if (Object.values(newErrors).some(Boolean)) return;

    setSubmitting(true);
    setSubmitError("");
    try {
      const latest = (await loadCart({ silent: true })) ?? items;

      if (latest.length === 0) {
        setSubmitError("Your cart is empty.");
        return;
      }
      if (latest.some((item) => getItemIssue(item.product, item.quantity, item.variantSku)?.blocking)) {
        setSubmitError(
          "Some items are out of stock or above the available quantity. Update your cart and try again."
        );
        return;
      }

      const source = selectedAddress || form;
      const shippingAddress = {
        fullName: source.fullName.trim(),
        phone: source.phone.trim(),
        address: source.address.trim(),
        landmark: (source.landmark || "").trim(),
        city: source.city.trim(),
        state: (source.state || "").trim(),
        postalCode: source.postalCode.trim(),
        country: "India",
      };
      if (!selectedAddress && saveAddress && (addresses?.length ?? 0) < 10) {
        const body = { ...form };
        delete body._id;
        api.post("/api/account/addresses", body).catch(() => {});
      }

      const order = await createOrder({ shippingAddress, items: latest, couponCode: coupon?.code || "", delivery, useCoins, giftWrap, giftMessage });

      // An order already exists at this point. A storage/refresh failure must not
      // stop navigation or encourage the shopper to create a duplicate order.
      try { localStorage.setItem(ADDRESS_KEY, JSON.stringify(shippingAddress)); } catch { /* optional */ }
      navigate(`/pay/${order.id}`);
      loadCart({ silent: true }).catch(() => {});
    } catch (err) {
      setSubmitError(getErrorMessage(err, "Couldn't place your order. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  const header = (
    <h1 className="mb-6 text-2xl font-bold text-secondary">Checkout</h1>
  );

  if (status === "loading" || status === "idle") {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {header}
        <CheckoutSkeleton />
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {header}
        <StateMessage
          icon={AlertCircle}
          iconClassName="text-danger"
          title="Couldn't load your cart"
          action={<Button onClick={() => loadCart()}>Try again</Button>}
        >
          We need your cart to set up the order. Check your connection and try again.
        </StateMessage>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {header}
        <StateMessage
          icon={ShoppingCart}
          title="Your cart is empty"
          action={
            <Link to="/" className={buttonClasses()}>
              Start shopping
            </Link>
          }
        >
          Add something to your cart before checking out.
        </StateMessage>
      </div>
    );
  }

  const local = getCartTotals(items, config);
  const live = quote.key === quoteKey ? quote.data : null;
  const { totalItems, subtotal } = local;
  const discount = live ? live.discount : coupon?.discount || 0;
  const shipping = live ? live.shipping : local.shipping;
  const totalAfterDiscount = live ? live.total : Math.max(0, subtotal + shipping - discount);
  const options = live?.options;
  const savings = live?.savings || 0;
  const coinDiscount = live?.coinDiscount || 0;
  const giftFee = live?.giftFee || 0;
  const coinInfo = live?.coins;
  const coinValue = config.coins?.value ?? 1;
  const codNote = live?.cod && !live.cod.available ? live.cod.reason : "";

  const summaryItems = items.map(({ id, product, quantity, variantSku, variantName }) => ({
    id,
    name: product.name,
    image: getProductImage(product),
    quantity,
    price: Number(product.price),
    variantName,
    variantSku,
    issue: getItemIssue(product, quantity, variantSku),
  }));
  const hasBlockingIssue = summaryItems.some((item) => item.issue?.blocking);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {header}
      <DemoBanner />

      <form onSubmit={handleSubmit} noValidate className="grid gap-8 lg:grid-cols-3">
        <section className="h-fit rounded-xl bg-white p-5 shadow-card sm:p-8 lg:col-span-2">
          <h2 className="text-lg font-bold text-secondary">Delivery address</h2>
          <p className="mt-1 text-sm text-slate-500">Where should we send your order?</p>

          {submitError && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-danger"
            >
              {submitError}{" "}
              {/stock|available|cart/i.test(submitError) && (
                <Link to="/cart" className="font-semibold underline">
                  Review your cart
                </Link>
              )}
            </div>
          )}

          {addresses === null && <div className="mt-6 h-28 animate-pulse rounded-2xl bg-violet-100/60" />}
          {addresses?.length > 0 && (
            <div className="mt-6 grid gap-3" role="radiogroup" aria-label="Delivery address">
              {addresses.map((a) => (
                <label key={a._id} className={`flex cursor-pointer gap-3 rounded-2xl border p-4 transition ${selectedId === a._id ? "border-violet-400 bg-violet-50/70 shadow-[0_3px_0_#ddd6fe]" : "border-violet-100 hover:border-violet-200"}`}>
                  <input type="radio" name="savedAddress" checked={selectedId === a._id} onChange={() => { setSelectedId(a._id); setErrors({}); }} className="mt-1 h-4 w-4" />
                  <span className="text-sm">
                    <span className="flex flex-wrap items-center gap-2 font-bold text-secondary">
                      {a.fullName} <span className="rounded-full bg-white px-2 py-0.5 text-xs text-primary ring-1 ring-violet-200">{a.label}</span>
                      {a.isDefault && <span className="text-xs font-bold text-emerald-700">Default</span>}
                    </span>
                    <span className="mt-1 block text-muted">{a.address}{a.landmark ? `, ${a.landmark}` : ""}, {a.city}{a.state ? `, ${a.state}` : ""} – {a.postalCode}</span>
                    <span className="mt-0.5 block text-muted">Mobile: {a.phone}</span>
                  </span>
                </label>
              ))}
              <label className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-4 text-sm font-bold ${selectedId === "new" ? "border-violet-400 bg-violet-50/70" : "border-dashed border-violet-200 text-primary"}`}>
                <input type="radio" name="savedAddress" checked={selectedId === "new"} onChange={() => setSelectedId("new")} className="h-4 w-4" />
                + Deliver to a new address
              </label>
            </div>
          )}
          {addresses !== null && selectedId === "new" && (
            <div className="mt-6">
              <AddressForm value={form} onChange={setForm} errors={errors} />
              {(addresses?.length ?? 0) < 10 && (
                <label className="mt-4 flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} className="h-4 w-4" />
                  Save this address for next time
                </label>
              )}
            </div>
          )}

          <div className="mt-8 border-t border-violet-100 pt-6">
            <h2 className="text-lg font-bold text-secondary">Delivery method</h2>
            <p className="mt-1 text-sm text-slate-500">
              {validPin ? `Estimates for PIN code ${validPin}` : "Add your PIN code above to see exact delivery dates."}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Delivery method">
              {[
                ["STANDARD", "Standard delivery", Truck, shipping === 0 || delivery !== "STANDARD" ? (subtotal - discount >= config.freeShippingMin || coupon?.freeShipping ? "Free" : formatPrice(config.shippingFee)) : formatPrice(shipping), options?.standard],
                ["EXPRESS", "Express delivery", Rocket, formatPrice(config.expressFee), options?.express],
              ].map(([value, label, Icon, price, window]) => {
                const blocked = value === "EXPRESS" && Boolean(validPin) && options && !options.express;
                return (
                  <label key={value} className={`flex cursor-pointer gap-3 rounded-2xl border p-4 transition ${blocked ? "cursor-not-allowed opacity-55" : ""} ${delivery === value ? "border-violet-400 bg-violet-50/70 shadow-[0_3px_0_#ddd6fe]" : "border-violet-100 hover:border-violet-300"}`}>
                    <input type="radio" name="deliveryMethod" value={value} checked={delivery === value} disabled={blocked} onChange={() => setDelivery(value)} className="mt-1 h-4 w-4" />
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="flex items-center justify-between gap-2 font-bold text-secondary">
                        <span className="flex items-center gap-2"><Icon size={16} className="text-primary" /> {label}</span>
                        <span className={price === "Free" ? "text-success" : ""}>{price}</span>
                      </span>
                      <span className="mt-1 block text-muted">
                        {blocked ? "Not available for this PIN code" : window ? `Arrives ${formatWindow(window)}` : value === "EXPRESS" ? "Fastest option, where available" : "Usually 2 to 6 working days"}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {codNote && (
              <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                <Banknote size={15} className="mt-0.5 shrink-0" /> {codNote}
              </p>
            )}
            {live?.deliveryError && <p role="alert" className="mt-3 text-xs font-semibold text-danger">{live.deliveryError}</p>}
          </div>
        </section>

        <aside className="h-fit rounded-xl bg-white p-6 shadow-card lg:sticky lg:top-[calc(var(--header-h,7rem)_+_1rem)]">
          <h2 className="text-lg font-bold text-secondary">
            Order summary{" "}
            <span className="text-sm font-medium text-slate-500">
              ({totalItems} {totalItems === 1 ? "item" : "items"})
            </span>
          </h2>

          <div className="mt-5 max-h-72 overflow-y-auto pr-1">
            <OrderItemsList items={summaryItems} />
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <label htmlFor="couponCode" className="text-sm font-semibold">Coupon code</label>
            {coupon ? (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-dashed border-emerald-300 bg-emerald-50 px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2 font-bold text-emerald-800"><Tag size={15} /> <span className="coupon-code">{coupon.code}</span> <span className="truncate font-medium">{coupon.description}</span></span>
                <button type="button" onClick={removeCoupon} className="shrink-0 text-xs font-bold text-emerald-800 underline">Remove</button>
              </div>
            ) : (
              <div className="mt-2 flex gap-2">
                <input
                  id="couponCode"
                  value={codeInput}
                  onChange={(e) => { setCodeInput(e.target.value.toUpperCase()); setCodeError(""); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submitCode(codeInput); } }}
                  placeholder="Enter code"
                  maxLength={20}
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm uppercase"
                />
                <Button type="button" variant="secondary" onClick={() => submitCode(codeInput)} loading={applying}>
                  Apply
                </Button>
              </div>
            )}
            {codeError && <p role="alert" className="mt-2 text-xs text-danger">{codeError}</p>}
            {!codeError && couponNotice && !coupon && <p className="mt-2 text-xs text-amber-700">{couponNotice}</p>}
            {live?.couponError && <p role="alert" className="mt-2 text-xs text-danger">{live.couponError}</p>}
            {!coupon && config.offers.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {config.offers.slice(0, 4).map((offer) => (
                  <button key={offer.code} type="button" title={offer.description} onClick={() => submitCode(offer.code)} className="coupon-code cursor-pointer hover:bg-pink-50">{offer.code}</button>
                ))}
              </div>
            )}
          </div>

          <div className="gift-card mt-5">
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={giftWrap} onChange={(event) => setGiftWrap(event.target.checked)} />
              <span className="min-w-0 text-sm">
                <b className="flex items-center gap-1.5 text-secondary"><Gift size={15} className="text-primary" /> Gift wrap <span className="font-medium text-muted">+ {formatPrice(config.giftWrapFee ?? 49)}</span></b>
                <small className="mt-0.5 block text-xs text-muted">Wrapped in recycled paper with a handwritten-style note. The invoice is left out of the parcel.</small>
              </span>
            </label>
            {giftWrap && (
              <textarea aria-label="Gift message" value={giftMessage} onChange={(event) => setGiftMessage(event.target.value.slice(0, 200))} rows={2} placeholder="Write a short message (optional)" className="field mt-3 resize-none text-sm" />
            )}
          </div>

          {coinInfo && (
            <div className="coins-card mt-5">
              <label className={`flex items-start gap-3 ${coinInfo.usable > 0 ? "cursor-pointer" : "opacity-70"}`}>
                <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={useCoins && coinInfo.usable > 0} disabled={coinInfo.usable <= 0} onChange={(event) => setUseCoins(event.target.checked)} />
                <span className="min-w-0 text-sm">
                  <b className="flex items-center gap-1.5 text-secondary"><Coins size={15} className="text-amber-500" /> {coinInfo.usable > 0 ? `Use ${coinInfo.usable} Nest Coins` : "Nest Coins"}{coinInfo.usable > 0 && <span className="font-extrabold text-emerald-600">save {formatPrice(coinInfo.usable * coinValue)}</span>}</b>
                  <small className="mt-0.5 block text-xs text-muted">{coinInfo.balance > 0 ? `You have ${coinInfo.balance} coins. Up to ${Math.round((config.coins?.maxRedeemPct ?? 0.2) * 100)}% of an order can be paid with coins.` : "Earn coins on every delivered order and spend them here."}</small>
                </span>
              </label>
              {coinInfo.earn > 0 && <p className="mt-2 text-xs font-semibold text-primary">You will earn {coinInfo.earn} coins when this order is delivered.</p>}
            </div>
          )}

          <div className="mt-5 border-t border-slate-100 pt-5">
            <PriceSummary subtotal={subtotal} shipping={shipping} discount={discount} coinDiscount={coinDiscount} giftFee={giftFee} couponCode={coupon?.code} total={totalAfterDiscount} expressLabel={delivery === "EXPRESS"} />
            {savings > 0 && <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-center text-xs font-bold text-emerald-700">You are saving {formatPrice(savings)} on this order</p>}
          </div>

          {delivery === "STANDARD" && (
            <div className="mt-4">
              <FreeShipBar subtotal={subtotal - discount} min={config.freeShippingMin} freeShipping={Boolean(coupon?.freeShipping)} />
            </div>
          )}

          {hasBlockingIssue && (
            <p className="mt-4 text-sm text-danger">
              Some items have stock problems. Go back to your cart to fix them.
            </p>
          )}

          <Button
            type="submit"
            fullWidth
            className="mt-5"
            loading={submitting}
            loadingText="Placing order..."
            disabled={hasBlockingIssue}
          >
            Place Order
          </Button>
          <Link to="/cart" className={`${buttonClasses({ variant: "secondary", fullWidth: true })} mt-3`}>
            Back to Cart
          </Link>

          <p className="mt-4 text-center text-xs text-slate-500">
            Your items are held for 15 minutes after you place the order.
          </p>
        </aside>
      </form>
    </div>
  );
}