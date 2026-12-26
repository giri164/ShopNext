/**
 * Bell in the header with an unread count; opens a list built by hooks/useNotifications.
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import useNotifications from "../hooks/useNotifications";
import { formatDateTime } from "../utils/delivery";

export default function NotificationBell({ enabled }) {
  const { items, unread, refresh, markSeen } = useNotifications(enabled);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!enabled) return null;

  function toggle() {
    if (!open) refresh();
    setOpen((value) => !value);
    if (open) markSeen();
  }

  return (
    <div ref={rootRef} className="relative">
      <button type="button" onClick={toggle} aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} aria-haspopup="dialog" aria-expanded={open} className="nav-icon-btn relative inline-flex">
        <Bell size={21} />
        {unread > 0 && <span className="notif-dot" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="notif-pop">
          <div className="flex items-center justify-between">
            <p className="theme-pop-title !mb-0">Notifications</p>
            {items.length > 0 && <button type="button" onClick={markSeen} className="text-xs font-bold text-primary hover:underline">Mark all as read</button>}
          </div>
          {items.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">You are all caught up. Order updates, coins and price drops show up here.</p>
          ) : (
            <ul className="mt-2">
              {items.map((item) => (
                <li key={item.id}>
                  <Link to={item.to} onClick={() => { setOpen(false); markSeen(); }} className="notif-item">
                    <b>{item.title}</b>
                    {item.text && <span>{item.text}</span>}
                    <small>{formatDateTime(item.at)}</small>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
