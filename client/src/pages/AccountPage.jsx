import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BadgeCheck, Coins, MapPin, Package, Pencil, Plus, ShieldCheck, Star, Trash2, User, Heart, LogOut } from "lucide-react";
import api from "../api/axios";
import AddressForm from "../components/AddressForm";
import { EMPTY_ADDRESS, validateAddress } from "../utils/address";
import FormField from "../components/FormField";
import Notice from "../components/Notice";
import PasswordStrength from "../components/PasswordStrength";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getCoins } from "../api/orders";
import InviteCard from "../components/InviteCard";
import { useConfig } from "../api/config";
import { formatDateTime } from "../utils/delivery";
import { formatPrice, getErrorMessage } from "../utils/helpers";
import { validateMobile, validateName, validatePassword } from "../utils/validators";

const TABS = [
  { id: "profile", label: "Profile", icon: User },
  { id: "coins", label: "Nest Coins", icon: Coins },
  { id: "addresses", label: "Addresses", icon: MapPin },
  { id: "security", label: "Login & security", icon: ShieldCheck },
];

function Card({ title, subtitle, children, action }) {
  return (
    <section className="rounded-xl bg-white p-6 shadow-card sm:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-secondary">{title}</h2>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function ProfileTab() {
  const { user, updateUser } = useAuth();
  const { notify } = useToast();
  const [form, setForm] = useState({ name: user.name || "", phone: user.phone || "" });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(e) {
    e.preventDefault();
    const next = { name: validateName(form.name), phone: validateMobile(form.phone, { required: false }) };
    setErrors(next);
    if (next.name || next.phone) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await api.put("/api/account/profile", { name: form.name.trim(), phone: form.phone.trim() });
      updateUser(data);
      setForm({ name: data.name || form.name.trim(), phone: data.phone ?? form.phone.trim() });
      notify("Profile updated");
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't save your profile."));
    } finally {
      setSaving(false);
    }
  }

  const change = (e) => {
    setForm((p) => ({ ...p, [e.target.name]: e.target.value }));
    setErrors((p) => ({ ...p, [e.target.name]: "" }));
  };

  return (
    <Card title="Personal details" subtitle="Used for your orders and delivery updates.">
      <form onSubmit={save} noValidate className="grid max-w-2xl gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2"><Notice>{error}</Notice></div>
        <FormField label="Full name" id="name" autoComplete="name" value={form.name} onChange={change} error={errors.name} />
        <FormField label="Mobile number" id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="10-digit mobile number" value={form.phone} onChange={change} error={errors.phone} />
        <div className="sm:col-span-2">
          <span className="text-sm font-semibold">Email</span>
          <div className="mt-1 flex flex-wrap items-center gap-3 rounded-xl border border-violet-100 bg-violet-50/60 px-4 py-3 text-sm">
            <span className="break-all font-semibold text-secondary">{user.email || "—"}</span>
            {user.emailVerified !== false && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                <BadgeCheck size={14} /> Verified
              </span>
            )}
          </div>
        </div>
        <div className="sm:col-span-2">
          <button type="submit" disabled={saving} className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white">
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </Card>
  );
}

function AddressesTab() {
  const { notify } = useToast();
  const [addresses, setAddresses] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState(EMPTY_ADDRESS);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api.get("/api/account/addresses")
      .then(({ data }) => active && setAddresses(data.addresses || []))
      .catch((err) => {
        if (!active) return;
        setAddresses([]);
        setError(getErrorMessage(err, "Couldn't load your addresses."));
      });
    return () => { active = false; };
  }, []);

  function openForm(address) {
    setEditing(address?._id || "new");
    setDraft(address ? { ...EMPTY_ADDRESS, ...address } : { ...EMPTY_ADDRESS, isDefault: !addresses?.length });
    setErrors({});
    setError("");
  }

  async function save(e) {
    e.preventDefault();
    const next = validateAddress(draft);
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    setSaving(true);
    setError("");
    try {
      const body = { ...draft };
      delete body._id;
      const { data } = editing === "new"
        ? await api.post("/api/account/addresses", body)
        : await api.put("/api/account/addresses/" + editing, body);
      setAddresses(data.addresses);
      setEditing(null);
      notify(editing === "new" ? "Address saved" : "Address updated");
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't save this address."));
    } finally {
      setSaving(false);
    }
  }

  async function remove(id) {
    try {
      const { data } = await api.delete("/api/account/addresses/" + id);
      setAddresses(data.addresses);
      notify("Address removed", "info");
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't remove this address."));
    }
  }

  async function makeDefault(address) {
    try {
      const body = { ...address, isDefault: true };
      delete body._id;
      const { data } = await api.put("/api/account/addresses/" + address._id, body);
      setAddresses(data.addresses);
      notify("Default address updated");
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't update the default address."));
    }
  }

  return (
    <Card
      title="Saved addresses"
      subtitle="Pick one at checkout. We fill in the city and state from the PIN code."
      action={!editing && addresses && addresses.length < 10 && (
        <button type="button" onClick={() => openForm(null)} className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">
          <Plus size={16} /> Add address
        </button>
      )}
    >
      <Notice>{error}</Notice>
      {editing && (
        <form onSubmit={save} noValidate className="mt-4 rounded-2xl border border-violet-100 bg-violet-50/40 p-5">
          <h3 className="mb-4 font-bold text-secondary">{editing === "new" ? "New address" : "Edit address"}</h3>
          <AddressForm value={draft} onChange={setDraft} errors={errors} showDefault />
          <div className="mt-5 flex gap-3">
            <button type="submit" disabled={saving} className="rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white">{saving ? "Saving…" : "Save address"}</button>
            <button type="button" onClick={() => setEditing(null)} className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold">Cancel</button>
          </div>
        </form>
      )}
      {!addresses && <div className="mt-4 h-32 animate-pulse rounded-2xl bg-violet-100/60" />}
      {addresses && addresses.length === 0 && !editing && (
        <div className="mt-2 rounded-2xl border border-dashed border-violet-200 p-8 text-center text-sm text-muted">
          <MapPin className="mx-auto mb-2 text-primary" />
          No saved addresses yet. Add one to check out in seconds.
        </div>
      )}
      {addresses && addresses.length > 0 && (
        <ul className="mt-4 grid gap-4 md:grid-cols-2">
          {addresses.map((a) => (
            <li key={a._id} className={`relative rounded-2xl border p-5 ${a.isDefault ? "border-violet-300 bg-violet-50/50" : "border-violet-100 bg-white"}`}>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-primary ring-1 ring-violet-200">{a.label}</span>
                {a.isDefault && <span className="flex items-center gap-1 text-xs font-bold text-emerald-700"><Star size={12} className="fill-current" /> Default</span>}
              </div>
              <p className="mt-3 font-bold text-secondary">{a.fullName} · {a.phone}</p>
              <p className="mt-1 text-sm text-muted">{a.address}{a.landmark ? `, ${a.landmark}` : ""}, {a.city}{a.state ? `, ${a.state}` : ""} – {a.postalCode}</p>
              <div className="mt-4 flex flex-wrap gap-4 text-sm font-semibold">
                <button type="button" onClick={() => openForm(a)} className="flex items-center gap-1 text-primary"><Pencil size={14} /> Edit</button>
                {!a.isDefault && <button type="button" onClick={() => makeDefault(a)} className="text-primary">Set as default</button>}
                <button type="button" onClick={() => remove(a._id)} className="flex items-center gap-1 text-danger"><Trash2 size={14} /> Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * Shows how this account can sign in: Google and/or a password.
 * A Google-created account has no password yet; it can choose one through
 * "Forgot password" (a code is emailed), which does not need the old password.
 */
function SignInMethods({ user }) {
  const rows = [
    {
      key: "google",
      label: "Google",
      on: Boolean(user?.googleLinked),
      detail: user?.googleLinked ? "You can use \"Continue with Google\" on the login page." : "Not connected. Log in with Google using this same email to connect it.",
    },
    {
      key: "password",
      label: "Password",
      on: user?.hasPassword !== false,
      detail: user?.hasPassword !== false ? "You can log in with your email and password." : "No password yet. Choose one if you also want to log in without Google.",
    },
  ];
  return (
    <Card title="Ways to sign in" subtitle="The methods connected to this account.">
      <ul className="grid gap-3">
        {rows.map((row) => (
          <li key={row.key} className="signin-method">
            <span className={`signin-dot ${row.on ? "is-on" : ""}`} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <b className="block text-secondary">{row.label}</b>
              <small className="block text-muted">{row.detail}</small>
            </span>
            <span className={`signin-state ${row.on ? "is-on" : ""}`}>{row.on ? "Connected" : "Not set"}</span>
          </li>
        ))}
      </ul>
      {user?.hasPassword === false && (
        <Link to="/forgot-password" state={{ email: user.email }} className="mt-4 inline-block text-sm font-semibold text-primary hover:underline">
          Set a password
        </Link>
      )}
    </Card>
  );
}

function SecurityTab() {
  const { user, updateUser, logout } = useAuth();
  const { notify } = useToast();
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const change = (e) => {
    setForm((p) => ({ ...p, [e.target.name]: e.target.value }));
    setErrors((p) => ({ ...p, [e.target.name]: "" }));
  };

  async function save(e) {
    e.preventDefault();
    const next = {
      currentPassword: form.currentPassword ? "" : "Enter your current password",
      newPassword: validatePassword(form.newPassword),
      confirm: form.confirm === form.newPassword ? "" : "Passwords don't match",
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await api.put("/api/account/password", { currentPassword: form.currentPassword, newPassword: form.newPassword });
      updateUser(data);
      setForm({ currentPassword: "", newPassword: "", confirm: "" });
      notify("Password changed. Other devices were signed out.");
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't change your password."));
    } finally {
      setSaving(false);
    }
  }

  async function signOutEverywhere() {
    try {
      await api.post("/api/account/logout-all");
    } catch {
      return notify("Couldn't sign out other devices. Try again.", "error");
    }
    logout();
    notify("Signed out from all devices", "info");
  }

  return (
    <div className="space-y-6">
      <SignInMethods user={user} />
      {/* A Google-created account has no current password to type, so the form is hidden for it. */}
      {user?.hasPassword !== false && (
      <Card title="Change password" subtitle="Changing it signs you out everywhere else.">
        <form onSubmit={save} noValidate className="grid max-w-xl gap-4">
          <Notice>{error}</Notice>
          <FormField label="Current password" id="currentPassword" type="password" autoComplete="current-password" value={form.currentPassword} onChange={change} error={errors.currentPassword} />
          <div>
            <FormField label="New password" id="newPassword" type="password" autoComplete="new-password" value={form.newPassword} onChange={change} error={errors.newPassword} />
            <PasswordStrength password={form.newPassword} />
          </div>
          <FormField label="Confirm new password" id="confirm" type="password" autoComplete="new-password" value={form.confirm} onChange={change} error={errors.confirm} />
          <div>
            <button type="submit" disabled={saving} className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white">{saving ? "Updating…" : "Update password"}</button>
          </div>
        </form>
        <Link to="/forgot-password" state={{ email: user?.email }} className="mt-4 inline-block text-sm font-semibold text-primary hover:underline">
          Forgot your password?
        </Link>
      </Card>
      )}
      <Card title="Devices" subtitle="Lost a phone or used a shared computer? Sign out of ShopNest everywhere.">
        <button type="button" onClick={signOutEverywhere} className="flex items-center gap-2 rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold">
          <LogOut size={16} /> Sign out of all devices
        </button>
      </Card>
    </div>
  );
}

const COIN_LABELS = { EARN: "Earned", REDEEM: "Spent", REFUND: "Returned", REVERSAL: "Adjusted", BONUS: "Bonus" };

function CoinsTab({ data }) {
  const config = useConfig();
  const rules = config.coins || { value: 1, earnRate: 0.02, maxRedeemPct: 0.2 };
  return (
    <div className="grid gap-5">
      <section className="coins-hero rounded-3xl p-6 text-white">
        <p className="text-sm font-semibold opacity-90">Your balance</p>
        <p className="mt-1 flex items-center gap-3 text-5xl font-black"><Coins size={40} /> {data ? data.coins : "…"}</p>
        <p className="mt-2 text-sm opacity-90">Worth {formatPrice((data?.coins || 0) * rules.value)} on your next order</p>
      </section>
      <section className="rounded-3xl border border-line bg-white p-6 shadow-card">
        <h2 className="text-lg font-black text-secondary">How Nest Coins work</h2>
        <ul className="mt-3 grid gap-2 text-sm text-muted">
          <li>Earn {Math.round(rules.earnRate * 100)} coins for every ₹100 you spend, credited when your order is delivered.</li>
          <li>1 coin = {formatPrice(rules.value)}. Use them at checkout on up to {Math.round(rules.maxRedeemPct * 100)}% of an order.</li>
          <li>Cancel an order and the coins you used come straight back. Coins earned on an order are taken back if it is returned.</li>
        </ul>
      </section>
      <InviteCard />
      <section className="rounded-3xl border border-line bg-white p-6 shadow-card">
        <h2 className="text-lg font-black text-secondary">Recent activity</h2>
        {!data ? (
          <p className="mt-3 text-sm text-muted">Loading…</p>
        ) : data.ledger.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No coin activity yet. Your first delivered order will earn some.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {data.ledger.map((entry, index) => (
              <li key={index} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0">
                  <b className="block text-secondary">{COIN_LABELS[entry.type] || entry.type}{entry.orderNo ? ` · ${entry.orderNo}` : ""}</b>
                  <small className="block truncate text-xs text-muted">{entry.note} · {formatDateTime(entry.at)}</small>
                </span>
                <b className={entry.amount >= 0 ? "text-emerald-600" : "text-rose-600"}>{entry.amount >= 0 ? "+" : ""}{entry.amount}</b>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function AccountPage() {
  const { user } = useAuth();
  const [coinData, setCoinData] = useState(null);
  useEffect(() => {
    let active = true;
    getCoins().then((data) => active && setCoinData(data)).catch(() => {});
    return () => { active = false; };
  }, []);
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "profile";
  const initials = (user?.name || "?").split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="hero-3d relative mb-8 overflow-hidden rounded-[2rem] px-6 py-8 text-white sm:px-10">
        <div className="hero-ring" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center gap-5">
          <span className="grid h-16 w-16 place-items-center overflow-hidden rounded-2xl bg-linear-to-br from-violet-400 to-pink-500 text-2xl font-black shadow-[0_10px_22px_-8px_rgb(var(--shadow-rgb)/0.55)]">
            {user?.avatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : initials}
          </span>
          <div>
            <p className="text-sm text-violet-200">Hello,</p>
            <h1 className="text-3xl font-black">{user?.name}</h1>
          </div>
          <div className="ml-auto flex flex-wrap gap-3">
            <Link to="?tab=coins" className="btn-3d btn-3d-glass px-4 py-2.5 text-sm"><Coins size={16} /> {coinData ? coinData.coins : 0} coins</Link>
            <Link to="/orders" className="btn-3d btn-3d-glass px-4 py-2.5 text-sm"><Package size={16} /> Orders</Link>
            <Link to="/wishlist" className="btn-3d btn-3d-glass px-4 py-2.5 text-sm"><Heart size={16} /> Wishlist</Link>
          </div>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[230px_1fr]">
        <nav aria-label="Account sections" className="flex gap-2 overflow-x-auto lg:flex-col">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setParams(id === "profile" ? {} : { tab: id })} className="keycap flex shrink-0 items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold">
              <Icon size={17} /> {label}
            </button>
          ))}
        </nav>
        <div>
          {tab === "profile" && <ProfileTab />}
          {tab === "coins" && <CoinsTab data={coinData} />}
          {tab === "addresses" && <AddressesTab />}
          {tab === "security" && <SecurityTab />}
        </div>
      </div>
    </div>
  );
}
