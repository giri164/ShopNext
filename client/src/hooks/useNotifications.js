/**
 * Builds the notification list for the bell: recent order status changes, return
 * decisions, Nest Coins credits and wishlist price drops, newest first. It polls
 * every minute and remembers which items were already seen.
 */
import { useCallback, useEffect, useState } from "react";
import api from "../api/axios";
import { getCoins, listOrders } from "../api/orders";
import { priceDrop } from "../utils/wishPrices";
import { statusMeta } from "../utils/orderStatus";
import { formatPrice } from "../utils/helpers";

const KEY = "shopnest_notif_seen_v1";
const RETURN_LABEL = { REQUESTED: "Return requested", APPROVED: "Return approved", REJECTED: "Return declined", REFUNDED: "Refund issued" };

export default function useNotifications(enabled) {
  const [items, setItems] = useState([]);
  const [seenAt, setSeenAt] = useState(() => Number(localStorage.getItem(KEY)) || 0);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const next = [];
    const [orders, coins, wish] = await Promise.all([
      listOrders().catch(() => []),
      getCoins().catch(() => null),
      api.get("/api/wishlist").then(({ data }) => data.products || []).catch(() => []),
    ]);
    orders.slice(0, 6).forEach((order) => {
      const number = order.orderNo || String(order.id).slice(-8).toUpperCase();
      const last = order.statusHistory?.[order.statusHistory.length - 1];
      if (last) next.push({ id: `o-${order.id}-${last.status}`, at: +new Date(last.at), title: `Order ${number}: ${statusMeta(last.status).label}`, text: last.note || "", to: `/orders/${order.id}` });
      const ret = order.returnRequest;
      if (ret?.status) next.push({ id: `r-${order.id}-${ret.status}`, at: +new Date(ret.refundedAt || ret.decidedAt || ret.requestedAt || Date.now()), title: `${RETURN_LABEL[ret.status]} for ${number}`, text: ret.adminNote || ret.reason || "", to: `/orders/${order.id}` });
    });
    (coins?.ledger || []).slice(0, 3).forEach((entry) => {
      if (entry.amount > 0) next.push({ id: `c-${entry.at}-${entry.amount}`, at: +new Date(entry.at), title: `+${entry.amount} Nest Coins`, text: entry.note, to: "/account?tab=coins" });
    });
    wish.forEach((product) => {
      const drop = priceDrop(product._id, product.price);
      if (drop) next.push({ id: `p-${product._id}-${product.price}`, at: Date.now(), title: `Price drop: ${product.name}`, text: `Now ${formatPrice(product.price)}, down ${formatPrice(drop.drop)}`, to: `/product/${product._id}` });
    });
    next.sort((a, b) => b.at - a.at);
    setItems(next.slice(0, 10));
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 60000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [enabled, refresh]);

  const markSeen = useCallback(() => {
    const now = Date.now();
    localStorage.setItem(KEY, String(now));
    setSeenAt(now);
  }, []);

  const unread = enabled ? items.filter((item) => item.at > seenAt).length : 0;
  return { items: enabled ? items : [], unread, refresh, markSeen };
}
