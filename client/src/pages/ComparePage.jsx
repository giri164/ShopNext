/**
 * Side-by-side comparison table of the products picked in the compare tray.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { GitCompareArrows, Loader2, ShoppingBag, X } from "lucide-react";
import api from "../api/axios";
import StateMessage from "../components/StateMessage";
import StarRating from "../components/StarRating";
import { useCart } from "../context/CartContext";
import { useCompare } from "../context/CompareContext";
import { useToast } from "../context/ToastContext";
import { discountOf, productId } from "../utils/catalog";
import ProductImage from "../components/ProductImage";
import { formatPrice, getErrorMessage, getProductImage, getProductStock } from "../utils/helpers";

export default function ComparePage() {
  const { items, remove, clear } = useCompare();
  const { addToCart, openDrawer } = useCart();
  const { notify } = useToast();
  const [details, setDetails] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const idsKey = items.map((item) => item._id).join(",");

  useEffect(() => {
    let active = true;
    if (!idsKey) return undefined;
    Promise.all(
      idsKey.split(",").map((id) =>
        api.get(`/api/products/${id}`).then(({ data }) => data.product ?? data).catch(() => null),
      ),
    ).then((rows) => {
      if (!active) return;
      const next = {};
      rows.forEach((row) => {
        if (row) next[String(productId(row))] = row;
      });
      setDetails(next);
      setLoading(false);
    });
    return () => { active = false; };
  }, [idsKey]);

  const columns = useMemo(
    () => items.map((item) => ({ ...item, ...(details[item._id] || {}), _id: item._id })),
    [items, details],
  );

  const lowestPrice = columns.length ? Math.min(...columns.map((c) => Number(c.price) || 0)) : 0;
  const topRating = columns.length ? Math.max(...columns.map((c) => Number(c.rating) || 0)) : 0;

  async function addColumn(column) {
    if (column.variants?.length) {
      notify("Choose an option on the product page", "info");
      return;
    }
    setBusy(column._id);
    try {
      await addToCart(column._id, 1);
      openDrawer();
    } catch (err) {
      notify(getErrorMessage(err, "Couldn't add this item."), "error");
    } finally {
      setBusy("");
    }
  }

  if (!items.length) {
    return (
      <StateMessage
        icon={GitCompareArrows}
        iconClassName="text-primary"
        title="Nothing to compare yet"
        action={<Link to="/" className="btn-3d rounded-xl px-5 py-2.5 text-sm font-bold">Browse products</Link>}
      >
        Tap the compare icon on up to four products and they will line up here, side by side.
      </StateMessage>
    );
  }

  const rows = [
    { label: "Price", render: (c) => <span className={Number(c.price) === lowestPrice && columns.length > 1 ? "cmp-best" : ""}><strong>{formatPrice(c.price)}</strong>{Number(c.price) === lowestPrice && columns.length > 1 && <em>Best price</em>}</span> },
    { label: "You save", render: (c) => (discountOf(c) > 0 ? <span className="text-emerald-600 font-bold">{discountOf(c)}% off · {formatPrice(Number(c.mrp) - Number(c.price))}</span> : <span className="text-muted">-</span>) },
    { label: "Rating", render: (c) => (Number(c.rating) > 0 ? <span className={`inline-flex items-center gap-2 ${Number(c.rating) === topRating && columns.length > 1 ? "cmp-best" : ""}`}><StarRating value={Number(c.rating)} /> <b>{Number(c.rating).toFixed(1)}</b>{Number(c.rating) === topRating && columns.length > 1 && <em>Top rated</em>}</span> : <span className="text-muted">No ratings yet</span>) },
    { label: "Brand", render: (c) => c.brand || "-" },
    { label: "Category", render: (c) => c.category || "-" },
    { label: "Availability", render: (c) => (getProductStock(c) > 0 ? <span className="text-emerald-600 font-bold">{getProductStock(c) <= 5 ? `Only ${getProductStock(c)} left` : "In stock"}</span> : <span className="text-rose-600 font-bold">Out of stock</span>) },
    { label: "Options", render: (c) => (c.variants?.length ? `${c.variants.length} available` : "Single option") },
    { label: "Key features", render: (c) => (c.highlights?.length ? <ul className="cmp-list">{c.highlights.slice(0, 5).map((h) => <li key={h}>{h}</li>)}</ul> : loading ? <Loader2 size={16} className="animate-spin text-primary" /> : <span className="text-muted">-</span>) },
  ];

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-primary">Side by side</p>
          <h1 className="text-3xl font-black text-secondary">Compare products</h1>
        </div>
        <button type="button" onClick={clear} className="rounded-xl border border-line px-4 py-2 text-sm font-bold text-muted hover:text-primary">Clear all</button>
      </div>

      <div className="cmp-wrap mt-6">
        <table className="cmp-table">
          <thead>
            <tr>
              <th scope="col" className="cmp-label" />
              {columns.map((c) => (
                <th scope="col" key={c._id}>
                  <div className="cmp-head">
                    <button type="button" className="cmp-remove" aria-label={`Remove ${c.name}`} onClick={() => remove(c._id)}><X size={15} /></button>
                    <Link to={`/product/${c._id}`} className="cmp-img"><ProductImage src={getProductImage(c)} alt={c.name} /></Link>
                    <Link to={`/product/${c._id}`} className="cmp-name">{c.name}</Link>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="cmp-label">{row.label}</th>
                {columns.map((c) => <td key={c._id}>{row.render(c)}</td>)}
              </tr>
            ))}
            <tr>
              <th scope="row" className="cmp-label" />
              {columns.map((c) => (
                <td key={c._id}>
                  <button type="button" onClick={() => addColumn(c)} disabled={getProductStock(c) <= 0 || busy === c._id} className="btn-3d flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50">
                    {busy === c._id ? <Loader2 size={16} className="animate-spin" /> : <ShoppingBag size={16} />}
                    {c.variants?.length ? "Choose option" : "Add to Bag"}
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </main>
  );
}
