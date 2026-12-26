/**
 * Admin: create, edit, disable and delete discount coupons.
 */
import { useEffect, useState } from "react";
import { AlertCircle, Pencil, Plus, Trash2 } from "lucide-react";
import api from "../../api/axios";
import ConfirmDialog from "../../components/ConfirmDialog";
import { getErrorMessage, formatPrice } from "../../utils/helpers";

const EMPTY = {
  code: "",
  type: "PERCENT",
  value: "",
  description: "",
  minOrderValue: "0",
  maxDiscount: "",
  usageLimit: "",
  expiresAt: "",
  active: true,
  isPublic: true,
};

const toForm = (c) => ({
  code: c.code,
  type: c.type,
  value: String(c.value ?? ""),
  description: c.description || "",
  minOrderValue: String(c.minOrderValue ?? 0),
  maxDiscount: c.maxDiscount == null ? "" : String(c.maxDiscount),
  usageLimit: c.usageLimit == null ? "" : String(c.usageLimit),
  expiresAt: c.expiresAt ? String(c.expiresAt).slice(0, 10) : "",
  active: c.active !== false,
  isPublic: c.isPublic !== false,
});

const describeValue = (c) =>
  c.type === "SHIP" ? "Free delivery" : c.type === "PERCENT" ? `${c.value}% off` : `${formatPrice(c.value)} off`;

export default function AdminCouponsPage() {
  const [coupons, setCoupons] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [rev, setRev] = useState(0);

  useEffect(() => {
    let active = true;
    api
      .get("/api/coupons")
      .then(({ data }) => active && setCoupons(data.coupons))
      .catch((e) => active && setError(getErrorMessage(e, "Couldn't load coupons.")));
    return () => {
      active = false;
    };
  }, [rev]);

  const set = (key) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm((current) => ({ ...current, [key]: value }));
  };

  function open(coupon) {
    setEditing(coupon || "new");
    setForm(coupon ? toForm(coupon) : EMPTY);
    setError("");
    setNotice("");
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = {
      code: form.code.trim().toUpperCase(),
      type: form.type,
      value: form.type === "SHIP" ? 0 : Number(form.value),
      description: form.description.trim(),
      minOrderValue: Number(form.minOrderValue || 0),
      maxDiscount: form.type === "PERCENT" && form.maxDiscount !== "" ? Number(form.maxDiscount) : null,
      usageLimit: form.usageLimit === "" ? null : Number(form.usageLimit),
      expiresAt: form.expiresAt || null,
      active: form.active,
      isPublic: form.isPublic,
    };
    try {
      if (editing === "new") await api.post("/api/coupons", body);
      else await api.put("/api/coupons/" + editing._id, body);
      setNotice(`Coupon ${body.code} saved`);
      setEditing(null);
      setRev((n) => n + 1);
    } catch (e) {
      setError(getErrorMessage(e, "Couldn't save the coupon."));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(coupon, key) {
    try {
      await api.put("/api/coupons/" + coupon._id, { [key]: !coupon[key] });
      setRev((n) => n + 1);
    } catch (e) {
      setError(getErrorMessage(e, "Couldn't update the coupon."));
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.delete("/api/coupons/" + removing._id);
      setNotice(`Coupon ${removing.code} deleted`);
      setRev((n) => n + 1);
    } catch (e) {
      setError(getErrorMessage(e, "Couldn't delete the coupon."));
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  return (
    <>
      <div className="admin-page-header">
        <div>
          <p className="admin-eyebrow">Marketing</p>
          <h1>Coupons</h1>
        </div>
        <button type="button" className="primary" onClick={() => open(null)}>
          <Plus size={15} className="mr-1 inline" /> New coupon
        </button>
      </div>
      {error && (
        <p role="alert" className="admin-alert">
          <AlertCircle size={18} />
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="admin-notice">{notice}</p>
      )}

      {editing && (
        <form onSubmit={save} className="admin-coupon-form" aria-label={editing === "new" ? "New coupon" : "Edit coupon"}>
          <h2>{editing === "new" ? "New coupon" : `Edit ${editing.code}`}</h2>
          <div className="admin-form-grid">
            <label>
              Code
              <input value={form.code} onChange={set("code")} required maxLength={20} placeholder="SUMMER15" disabled={editing !== "new"} />
            </label>
            <label>
              Type
              <select value={form.type} onChange={set("type")}>
                <option value="PERCENT">Percent off</option>
                <option value="FIXED">Fixed amount off</option>
                <option value="SHIP">Free standard delivery</option>
              </select>
            </label>
            {form.type !== "SHIP" && (
              <label>
                {form.type === "PERCENT" ? "Percent (1–100)" : "Amount (₹)"}
                <input type="number" min="1" max={form.type === "PERCENT" ? 100 : undefined} step="any" value={form.value} onChange={set("value")} required />
              </label>
            )}
            {form.type === "PERCENT" && (
              <label>
                Max discount (₹)
                <input type="number" min="1" step="any" value={form.maxDiscount} onChange={set("maxDiscount")} placeholder="No cap" />
              </label>
            )}
            <label>
              Minimum order (₹)
              <input type="number" min="0" step="any" value={form.minOrderValue} onChange={set("minOrderValue")} />
            </label>
            <label>
              Usage limit
              <input type="number" min="1" step="1" value={form.usageLimit} onChange={set("usageLimit")} placeholder="Unlimited" />
            </label>
            <label>
              Expires on
              <input type="date" value={form.expiresAt} onChange={set("expiresAt")} />
            </label>
            <label className="admin-form-wide">
              Description shown to shoppers
              <input value={form.description} onChange={set("description")} maxLength={160} placeholder="Leave blank to generate one" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <label className="admin-check">
              <input type="checkbox" checked={form.active} onChange={set("active")} /> Active
            </label>
            <label className="admin-check">
              <input type="checkbox" checked={form.isPublic} onChange={set("isPublic")} /> Show in public offers
            </label>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="primary" disabled={busy}>
              {busy ? "Saving…" : "Save coupon"}
            </button>
            <button type="button" disabled={busy} onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {!coupons ? (
        !error && <div className="admin-table-skeleton" />
      ) : coupons.length ? (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Offer</th>
                <th>Min order</th>
                <th>Used</th>
                <th>Expires</th>
                <th>Active</th>
                <th>Public</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {coupons.map((c) => (
                <tr key={c._id}>
                  <td><span className="coupon-code">{c.code}</span></td>
                  <td>
                    {describeValue(c)}
                    {c.maxDiscount ? <small className="block text-slate-500">up to {formatPrice(c.maxDiscount)}</small> : null}
                  </td>
                  <td>{c.minOrderValue ? formatPrice(c.minOrderValue) : "None"}</td>
                  <td>{c.usedCount || 0}{c.usageLimit ? ` / ${c.usageLimit}` : ""}</td>
                  <td>{c.expiresAt ? new Date(c.expiresAt).toLocaleDateString("en-IN") : "Never"}</td>
                  <td>
                    <label className="admin-check">
                      <input type="checkbox" checked={c.active} onChange={() => toggle(c, "active")} aria-label={`${c.code} active`} />
                    </label>
                  </td>
                  <td>
                    <label className="admin-check">
                      <input type="checkbox" checked={c.isPublic !== false} onChange={() => toggle(c, "isPublic")} aria-label={`${c.code} public`} />
                    </label>
                  </td>
                  <td>
                    <div className="flex gap-2">
                      <button type="button" aria-label={`Edit ${c.code}`} onClick={() => open(c)}>
                        <Pencil size={14} />
                      </button>
                      <button type="button" className="remove" aria-label={`Delete ${c.code}`} onClick={() => setRemoving(c)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="admin-empty">No coupons yet. Create the first one.</p>
      )}

      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete this coupon?"
        message={`${removing?.code || ""} will stop working immediately. Past orders keep their discount.`}
        confirmText="Delete coupon"
        cancelText="Keep it"
        loading={busy}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
      />
    </>
  );
}
