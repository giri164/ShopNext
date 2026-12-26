/**
 * Admin: newsletter subscribers with search and CSV export.
 */
import { useEffect, useState } from "react";
import { AlertCircle, Download, Search } from "lucide-react";
import api from "../../api/axios";
import Pagination from "../../components/Pagination";
import { formatDateTime } from "../../utils/delivery";
import { getErrorMessage } from "../../utils/helpers";
import { exportSubscribers } from "./service";

export default function AdminSubscribersPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api
        .get("/api/admin/subscribers", { params: { search: search || undefined, page } })
        .then(({ data: d }) => {
          if (active) {
            setData(d);
            setError("");
          }
        })
        .catch((e) => active && setError(getErrorMessage(e, "Couldn't load subscribers.")));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, page]);

  async function download() {
    setBusy(true);
    try {
      await exportSubscribers();
    } catch (e) {
      setError(getErrorMessage(e, "Couldn't export subscribers."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="admin-page-header">
        <div>
          <p className="admin-eyebrow">Marketing</p>
          <h1>
            Newsletter subscribers {data ? <span className="admin-count">{data.total}</span> : null}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="admin-search">
            <Search size={17} />
            <span className="sr-only">Search subscribers</span>
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search email"
            />
          </label>
          <button type="button" disabled={busy} onClick={download}>
            <Download size={15} className="mr-1 inline" /> Export CSV
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="admin-alert">
          <AlertCircle size={18} />
          {error}
        </p>
      )}
      {!data ? (
        !error && <div className="admin-table-skeleton" />
      ) : data.subscribers.length ? (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Source</th>
                <th>Subscribed</th>
              </tr>
            </thead>
            <tbody>
              {data.subscribers.map((s) => (
                <tr key={s._id}>
                  <td>{s.email}</td>
                  <td>{s.source}</td>
                  <td>{formatDateTime(s.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="admin-empty">No subscribers yet.</p>
      )}
      {data && <Pagination page={page} totalPages={data.pages} onChange={setPage} />}
    </>
  );
}
