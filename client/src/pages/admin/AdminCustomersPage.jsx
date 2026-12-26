/**
 * Admin: customer list with search, and block / unblock.
 */
import { useEffect, useState } from "react";
import { AlertCircle, Ban, CheckCircle2, Search } from "lucide-react";
import api from "../../api/axios";
import Pagination from "../../components/Pagination";
import { formatPrice, getErrorMessage } from "../../utils/helpers";

export default function AdminCustomersPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rev, setRev] = useState(0);

  async function setBlocked(customer, blocked) {
    const verb = blocked ? "Block" : "Unblock";
    if (!window.confirm(`${verb} ${customer.name}? ${blocked ? "They will be signed out and unable to sign in or order." : "They will be able to sign in again."}`)) return;
    setError("");
    try {
      await api.put("/api/admin/customers/" + customer._id + "/block", { blocked });
      setNotice(`${customer.name} ${blocked ? "blocked" : "unblocked"}`);
      setRev((n) => n + 1);
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't update this customer."));
    }
  }

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setError("");
      try {
        const response = await api.get("/api/admin/customers", { params: { search, page, limit: 20 } });
        if (active) setData(response.data);
      } catch (err) {
        if (active) setError(getErrorMessage(err, "Couldn't load customers."));
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [search, page, rev]);

  return (
    <>
      <div className="admin-page-header">
        <div><p className="admin-eyebrow">Accounts</p><h1>Customers</h1></div>
        <label className="admin-search"><Search size={17}/><span className="sr-only">Search customers</span><input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search name or email"/></label>
      </div>
      {error && <p role="alert" className="admin-alert"><AlertCircle size={18}/>{error}</p>}
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      {!data ? <div className="admin-table-skeleton"/> : data.customers.length ? (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Customer</th><th>Email</th><th>Joined</th><th>Orders</th><th>Revenue contributed</th><th>Last order</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{data.customers.map((customer) => (
              <tr key={customer._id}>
                <td><strong>{customer.name}</strong>{customer.phone && <small className="block text-slate-500">{customer.phone}</small>}</td>
                <td>{customer.email}</td>
                <td>{new Date(customer.createdAt).toLocaleDateString("en-IN")}</td>
                <td>{customer.orderCount}</td>
                <td>{formatPrice(customer.spent)}</td>
                <td>{customer.lastOrderAt ? new Date(customer.lastOrderAt).toLocaleDateString("en-IN") : "Never"}</td>
                <td>{customer.blocked ? <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700">Blocked</span> : <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">Active</span>}</td>
                <td>{customer.isAdmin ? null : customer.blocked
                  ? <button type="button" onClick={() => setBlocked(customer, false)}><CheckCircle2 size={14} className="mr-1 inline"/>Unblock</button>
                  : <button type="button" className="remove" onClick={() => setBlocked(customer, true)}><Ban size={14} className="mr-1 inline"/>Block</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="admin-empty">No customers match this search.</p>}
      {data && <Pagination page={page} totalPages={data.pages} onChange={setPage}/>}
    </>
  );
}
