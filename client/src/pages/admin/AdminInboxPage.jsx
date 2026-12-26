/**
 * Admin: messages sent through the Contact us form.
 */
import { useEffect, useState } from "react";
import { AlertCircle, Mail, MailOpen, Trash2 } from "lucide-react";
import api from "../../api/axios";
import ConfirmDialog from "../../components/ConfirmDialog";
import Pagination from "../../components/Pagination";
import { formatDateTime } from "../../utils/delivery";
import { getErrorMessage } from "../../utils/helpers";

const TABS = [
  ["", "All"],
  ["unread", "Unread"],
  ["read", "Read"],
];

export default function AdminInboxPage() {
  const [tab, setTab] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState("");
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [rev, setRev] = useState(0);

  useEffect(() => {
    let active = true;
    api
      .get("/api/admin/messages", { params: { status: tab || undefined, page } })
      .then(({ data: d }) => {
        if (active) {
          setData(d);
          setError("");
        }
      })
      .catch((e) => active && setError(getErrorMessage(e, "Couldn't load messages.")));
    return () => {
      active = false;
    };
  }, [tab, page, rev]);

  async function mark(message, read) {
    try {
      await api.put("/api/admin/messages/" + message._id, { read });
      setRev((n) => n + 1);
    } catch (e) {
      setError(getErrorMessage(e, "Couldn't update the message."));
    }
  }

  function toggleOpen(message) {
    const next = openId === message._id ? "" : message._id;
    setOpenId(next);
    if (next && !message.read) mark(message, true);
  }

  async function remove() {
    setBusy(true);
    try {
      await api.delete("/api/admin/messages/" + removing._id);
      setRev((n) => n + 1);
    } catch (e) {
      setError(getErrorMessage(e, "Couldn't delete the message."));
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  return (
    <>
      <div className="admin-page-header">
        <div>
          <p className="admin-eyebrow">Support</p>
          <h1>
            Inbox {data?.unread ? <span className="admin-count">{data.unread} unread</span> : null}
          </h1>
        </div>
        <div className="flex gap-2" role="tablist" aria-label="Message filter">
          {TABS.map(([value, label]) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={tab === value ? "primary" : ""}
              onClick={() => {
                setTab(value);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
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
      ) : data.messages.length ? (
        data.messages.map((m) => (
          <article key={m._id} className={m.read ? "" : "admin-unread"}>
            <button type="button" className="admin-message-head" onClick={() => toggleOpen(m)} aria-expanded={openId === m._id}>
              <span className="flex min-w-0 items-center gap-3">
                {m.read ? <MailOpen size={18} className="shrink-0 text-slate-400" /> : <Mail size={18} className="shrink-0 text-primary" />}
                <span className="min-w-0 text-left">
                  <strong className="block truncate">{m.subject || "(no subject)"}</strong>
                  <small className="block truncate text-slate-500">{m.name} · {m.email}</small>
                </span>
              </span>
              <small className="shrink-0 text-slate-500">{formatDateTime(m.createdAt)}</small>
            </button>
            {openId === m._id && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <p className="whitespace-pre-wrap text-sm leading-6">{m.message}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <a className="admin-link-btn" href={`mailto:${m.email}?subject=${encodeURIComponent("Re: " + (m.subject || "your message"))}`}>
                    Reply by email
                  </a>
                  <button type="button" onClick={() => mark(m, !m.read)}>
                    {m.read ? "Mark unread" : "Mark read"}
                  </button>
                  <button type="button" className="remove" onClick={() => setRemoving(m)}>
                    <Trash2 size={14} className="mr-1 inline" /> Delete
                  </button>
                </div>
              </div>
            )}
          </article>
        ))
      ) : (
        <p className="admin-empty">No messages here.</p>
      )}
      {data && <Pagination page={page} totalPages={data.pages} onChange={setPage} />}
      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete this message?"
        message="This cannot be undone."
        confirmText="Delete message"
        cancelText="Keep it"
        loading={busy}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
      />
    </>
  );
}
