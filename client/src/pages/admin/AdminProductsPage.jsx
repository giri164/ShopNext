/**
 * Admin: product table with search and category filter, add / edit / delete, CSV import with a preview, CSV export and template, and bulk price / stock / delete actions.
 */
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Download, FileUp, FileText, Plus, Search, Trash2, Upload } from "lucide-react";
import ProductImage from "../../components/ProductImage";
import Pagination from "../../components/Pagination";
import { productPhoto } from "../../utils/productPhotos";
import { CATEGORIES } from "../../utils/catalog";
import { csvToObjects } from "../../utils/csv";
import { normalizeProduct, PRODUCT_TAGS } from "../../utils/productInput";
import { formatPrice } from "../../utils/helpers";
import { bulkChange, bulkRemove, changeProduct, details, downloadTemplate, exportCatalog, importProducts, message, products } from "./service";

const EMPTY = {
  name: "", brand: "", category: CATEGORIES[0].name, price: "", mrp: "", stock: "", image: "", description: "",
  highlights: "", tags: [], howToUse: "", ingredients: "", variants: "",
};

const CHUNK = 100;

function toForm(product) {
  return {
    ...EMPTY,
    ...product,
    price: product.price ?? "",
    mrp: product.mrp ?? "",
    stock: product.stock ?? "",
    highlights: (product.highlights || []).join("\n"),
    tags: product.tags || [],
    variants: product.variants?.length ? JSON.stringify(product.variants, null, 2) : "",
  };
}

export default function AdminProductsPage() {
  const [form, setForm] = useState(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState(() => new Set());
  const [percent, setPercent] = useState("");
  const [stockValue, setStockValue] = useState("");
  const [imported, setImported] = useState(null);
  const [progress, setProgress] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      products(search, page, category)
        .then((result) => {
          if (!active) return;
          setData(result);
          setError("");
        })
        .catch((e) => active && setError(message(e)));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, category, page, revision]);

  async function run(task) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  function save(event) {
    event.preventDefault();
    const { data: clean, errors } = normalizeProduct({ ...form, highlights: form.highlights });
    if (errors.length) return setError(errors[0]);
    run(async () => {
      await changeProduct(form._id, clean);
      setForm(null);
      setPage(1);
      setRevision((n) => n + 1);
      setNotice(form._id ? "Product updated" : "Product added");
    });
  }

  function toggle(id) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePage() {
    const ids = (data?.products || []).map((p) => p._id);
    setSelected((current) => {
      const next = new Set(current);
      const all = ids.every((id) => next.has(id));
      ids.forEach((id) => (all ? next.delete(id) : next.add(id)));
      return next;
    });
  }

  function applyBulk(change, done) {
    run(async () => {
      const result = await bulkChange([...selected], change);
      setNotice(`${done}: ${result.modified} products updated`);
      setPercent("");
      setStockValue("");
      setRevision((n) => n + 1);
    });
  }

  function removeSelected() {
    if (!window.confirm(`Delete ${selected.size} selected products? This cannot be undone.`)) return;
    run(async () => {
      const result = await bulkRemove([...selected]);
      setSelected(new Set());
      setPage(1);
      setRevision((n) => n + 1);
      setNotice(`${result.deleted} products deleted`);
    });
  }

  async function chooseFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setNotice("");
    try {
      const text = await file.text();
      let rows;
      if (/\.json$/i.test(file.name)) {
        rows = JSON.parse(text);
        if (!Array.isArray(rows)) throw new Error("The JSON file must contain a list of products");
      } else rows = csvToObjects(text);
      if (!rows.length) throw new Error("No products found in that file");
      const problems = [];
      rows.forEach((row, index) => {
        const { errors } = normalizeProduct(row);
        if (errors.length) problems.push({ row: index + 1, name: String(row.name || "").slice(0, 60), message: errors[0] });
      });
      setImported({ fileName: file.name, rows, problems });
    } catch (e) {
      setImported(null);
      setError("Could not read that file: " + e.message);
    }
  }

  function startImport() {
    if (!imported) return;
    run(async () => {
      const totals = { created: 0, skipped: 0, errors: 0 };
      for (let start = 0; start < imported.rows.length; start += CHUNK) {
        setProgress(`Importing ${Math.min(start + CHUNK, imported.rows.length)} of ${imported.rows.length}…`);
        const result = await importProducts(imported.rows.slice(start, start + CHUNK));
        totals.created += result.created;
        totals.skipped += result.skipped.length;
        totals.errors += result.errors.length;
      }
      setProgress("");
      setImported(null);
      setPage(1);
      setRevision((n) => n + 1);
      setNotice(`Import finished: ${totals.created} added, ${totals.skipped} skipped (already in the store), ${totals.errors} with problems`);
    }).finally(() => setProgress(""));
  }

  const pageIds = (data?.products || []).map((p) => p._id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.has(id));

  return (
    <>
      <div className="admin-page-header">
        <div>
          <p className="admin-eyebrow">Catalogue</p>
          <h1>Product management</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}><Upload size={15} className="mr-1 inline" /> Import CSV</button>
          <input ref={fileRef} type="file" accept=".csv,.json,text/csv,application/json" className="sr-only" aria-label="Choose a CSV or JSON file to import" onChange={chooseFile} />
          <button type="button" disabled={busy} onClick={() => run(exportCatalog)}><Download size={15} className="mr-1 inline" /> Export CSV</button>
          <button type="button" disabled={busy} onClick={downloadTemplate}><FileText size={15} className="mr-1 inline" /> Template</button>
          <button type="button" className="primary" disabled={busy || !!form} onClick={() => { setForm(EMPTY); setError(""); setNotice(""); }}><Plus size={15} className="mr-1 inline" /> Add product</button>
        </div>
      </div>

      {error && <p role="alert" className="admin-alert"><AlertCircle size={18} />{error}</p>}
      {notice && <p role="status" className="admin-notice">{notice}</p>}

      {imported && (
        <section className="admin-import" aria-label="Import preview">
          <div className="row">
            <strong><FileUp size={16} className="mr-1 inline" /> {imported.fileName}</strong>
            <span className="text-sm">{imported.rows.length} rows · {imported.rows.length - imported.problems.length} look good · {imported.problems.length} have problems</span>
          </div>
          {imported.problems.length > 0 && (
            <ul className="text-sm">
              {imported.problems.slice(0, 5).map((p) => <li key={p.row}>Row {p.row} {p.name && `(${p.name})`}: {p.message}</li>)}
              {imported.problems.length > 5 && <li>…and {imported.problems.length - 5} more. Rows with problems are skipped.</li>}
            </ul>
          )}
          <p className="text-sm">Products whose name is already in the store are skipped, so it is safe to import the same file twice.</p>
          {progress && <p role="status">{progress}</p>}
          <div className="flex gap-2">
            <button type="button" className="primary" disabled={busy || imported.rows.length === imported.problems.length} onClick={startImport}>
              {busy ? "Importing…" : `Import ${imported.rows.length - imported.problems.length} products`}
            </button>
            <button type="button" disabled={busy} onClick={() => setImported(null)}>Cancel</button>
          </div>
        </section>
      )}

      {form ? (
        <form onSubmit={save} aria-label={form._id ? "Edit product" : "New product"}>
          <h2 className="mb-4 text-xl font-bold">{form._id ? "Edit product" : "New product"}</h2>
          <fieldset disabled={busy} className="admin-form-grid">
            <label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
            <label>Brand<input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} required /></label>
            <label>Category
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => <option key={c.name}>{c.name}</option>)}
              </select>
            </label>
            <label>Price (₹)<input type="number" min="0" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></label>
            <label>MRP (₹)<input type="number" min="0" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} /></label>
            <label>Stock<input type="number" min="0" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} /></label>
            <label className="admin-form-wide">Image link or path
              <input value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="/shopnest-products/beauty/your-image.svg or https://…" required />
            </label>
            {form.image && (
              <div className="admin-form-wide flex items-center gap-3 text-sm">
                <span className="size-20 shrink-0"><ProductImage src={productPhoto({ name: form.name, image: form.image })} alt="Preview" iconSize={32} /></span>
                Preview
              </div>
            )}
            <label className="admin-form-wide">Description<textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required /></label>
            <label className="admin-form-wide">Highlights (one per line)<textarea rows={3} value={form.highlights} onChange={(e) => setForm({ ...form, highlights: e.target.value })} /></label>
            <div className="admin-form-wide">
              <span className="text-sm font-semibold">Badges</span>
              <div className="mt-1 flex flex-wrap gap-3">
                {PRODUCT_TAGS.map((tag) => (
                  <label key={tag} className="admin-check">
                    <input type="checkbox" checked={form.tags.includes(tag)} onChange={(e) => setForm({ ...form, tags: e.target.checked ? [...form.tags, tag] : form.tags.filter((t) => t !== tag) })} /> {tag}
                  </label>
                ))}
              </div>
            </div>
            <label className="admin-form-wide">How to use<textarea rows={2} value={form.howToUse} onChange={(e) => setForm({ ...form, howToUse: e.target.value })} /></label>
            <label className="admin-form-wide">Ingredients<textarea rows={2} value={form.ingredients} onChange={(e) => setForm({ ...form, ingredients: e.target.value })} /></label>
            <label className="admin-form-wide">Variants (JSON, optional)
              <textarea rows={4} value={form.variants} onChange={(e) => setForm({ ...form, variants: e.target.value })} placeholder='[{"sku":"ABC-1","name":"Red","size":"","color":"#c0392b","stock":20}]' />
            </label>
            <div className="admin-form-wide flex gap-2">
              <button type="submit" className="primary">Save product</button>
              <button type="button" onClick={() => setForm(null)}>Cancel</button>
            </div>
          </fieldset>
        </form>
      ) : (
        <>
          <div className="admin-order-filters">
            <label className="admin-search">
              <Search size={17} />
              <span className="sr-only">Search products</span>
              <input type="search" aria-label="Search products" placeholder="Search by name or brand" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </label>
            <label>
              Category
              <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
                <option value="">All categories</option>
                {CATEGORIES.map((c) => <option key={c.name}>{c.name}</option>)}
              </select>
            </label>
            {data && <span className="text-sm text-slate-500">{data.total ?? data.products.length} products</span>}
          </div>

          {selected.size > 0 && (
            <div className="admin-bulk" role="region" aria-label="Bulk actions">
              <strong>{selected.size} selected</strong>
              <label>Price change %
                <input type="number" step="1" value={percent} onChange={(e) => setPercent(e.target.value)} placeholder="e.g. -10 or 5" />
              </label>
              <button type="button" disabled={busy || percent === ""} onClick={() => applyBulk({ priceChangePercent: Number(percent) }, "Prices changed")}>Apply</button>
              <label>Set stock
                <input type="number" min="0" value={stockValue} onChange={(e) => setStockValue(e.target.value)} placeholder="e.g. 50" />
              </label>
              <button type="button" disabled={busy || stockValue === ""} onClick={() => applyBulk({ stock: Number(stockValue) }, "Stock set")}>Apply</button>
              <button type="button" className="remove" disabled={busy} onClick={removeSelected}><Trash2 size={14} className="mr-1 inline" /> Delete</button>
              <button type="button" disabled={busy} onClick={() => setSelected(new Set())}>Clear</button>
            </div>
          )}

          {!data ? (
            !error && <div className="admin-table-skeleton" />
          ) : !data.products.length ? (
            <p className="admin-empty">No products found.</p>
          ) : (
            <>
              <label className="admin-check mb-2">
                <input type="checkbox" checked={allOnPage} onChange={togglePage} aria-label="Select all products on this page" /> Select this page
              </label>
              {data.products.map((p) => (
                <article key={p._id} className="row">
                  <input type="checkbox" className="admin-pick" checked={selected.has(p._id)} onChange={() => toggle(p._id)} aria-label={`Select ${p.name}`} />
                  <div className="size-16 shrink-0"><ProductImage src={productPhoto(p)} alt={p.name} iconSize={32} /></div>
                  <div className="min-w-0 flex-1">
                    <b>{p.name}</b>
                    <p className="text-sm text-slate-500">{p.brand} · {p.category} · {formatPrice(p.price)} · {p.stock} in stock</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} onClick={() => run(async () => setForm(toForm(await details(p._id))))}>Edit</button>
                    <button type="button" className="remove" disabled={busy} onClick={() => { if (window.confirm("Delete " + p.name + "?")) run(async () => { await changeProduct(p._id, null); setRevision((n) => n + 1); setNotice("Product deleted"); }); }}>Delete</button>
                  </div>
                </article>
              ))}
            </>
          )}
          <Pagination page={page} totalPages={data?.pages || 0} onChange={setPage} />
        </>
      )}
    </>
  );
}
