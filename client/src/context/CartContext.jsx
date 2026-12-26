/**
 * The shopping bag.
 * Signed-in customers have a server-side cart; the provider keeps a local copy for
 * instant updates and rolls back if the API refuses (for example not enough stock).
 * It also supports a browser-stored guest bag that is merged into the account at
 * login, owns the slide-in bag drawer and remembers the applied coupon code.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import api, { preview } from "../api/axios";
import { useAuth } from "./AuthContext";

const Cart = createContext(null);
export const useCart = () => useContext(Cart);

const GUEST_KEY = preview ? "shopnest_demo_guest_cart_v1" : "shopnest_guest_cart_v1";
const COUPON_KEY = preview ? "shopnest_demo_coupon" : "shopnest_coupon";

// Read JSON from localStorage, returning the fallback on any problem.
const readJson = (storageKey, fallback) => {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    return value ?? fallback;
  } catch {
    return fallback;
  }
};
// Write JSON to localStorage; storage errors (private mode, full) are ignored.
const writeJson = (storageKey, value) => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    return;
  }
};
const reject = (message) => Object.assign(new Error(message), { response: { status: 400, data: { message } } });
const keyOf = (id, variantSku = "") => `${id}::${variantSku || ""}`;

const snapshot = (product) => ({
  _id: product._id,
  name: product.name,
  brand: product.brand,
  price: product.price,
  mrp: product.mrp,
  image: product.image,
  images: product.images,
  category: product.category,
  stock: product.stock,
  variants: product.variants || [],
});

const toItem = (row) => {
  const variant = row.variantSku ? row.product.variants?.find((v) => v.sku === row.variantSku) : null;
  return {
    id: row.product._id,
    product: variant?.price != null ? { ...row.product, price: variant.price } : row.product,
    quantity: row.qty,
    variantSku: row.variantSku || "",
    variantName: variant?.name || row.variantName || "",
  };
};

// Stock the shopper can still add for a product or variant.
const availableStock = (product, variantSku) => {
  const variant = variantSku ? product.variants?.find((v) => v.sku === variantSku) : null;
  return variant ? Number(variant.stock || 0) : Number(product.stock || 0);
};

// Provides items, totals, add/update/remove/clear and the drawer controls to the whole app.
export function CartProvider({ children }) {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("idle");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [coupon, setCoupon] = useState(null);
  const [couponNotice, setCouponNotice] = useState("");
  const seq = useRef(0);

  const syncServer = useCallback(async (method = "get", suffix = "", data) => {
    const key = ++seq.current;
    const response = await api({ method, url: "/api/cart" + suffix, data });
    if (seq.current !== key) return [];
    const rows = response.data.items ?? response.data.cart?.items;
    if (!Array.isArray(rows)) throw new Error("Invalid cart");
    const nextItems = rows
      .filter((i) => i.product)
      .map((i) => toItem({ ...i, qty: i.qty ?? i.quantity }));
    setItems(nextItems);
    setStatus("ready");
    return nextItems;
  }, []);

  const loadGuest = useCallback(async () => {
    const rows = readJson(GUEST_KEY, []);
    if (!Array.isArray(rows) || !rows.length) {
      setItems([]);
      setStatus("ready");
      return [];
    }
    let fresh;
    try {
      const ids = [...new Set(rows.map((row) => row.product._id))].join(",");
      const { data } = await api.get("/api/products", { params: { ids, limit: 50 } });
      const byId = new Map((data.products || []).map((p) => [p._id, p]));
      fresh = rows
        .filter((row) => byId.has(row.product._id))
        .map((row) => ({ ...row, product: snapshot(byId.get(row.product._id)) }));
    } catch {
      fresh = rows;
    }
    writeJson(GUEST_KEY, fresh);
    const next = fresh.map(toItem);
    setItems(next);
    setStatus("ready");
    return next;
  }, []);

  const loadCart = useCallback(({ silent = false } = {}) => {
    if (!silent) setStatus("loading");
    const request = user ? syncServer() : loadGuest();
    return request.catch((error) => {
      if (!silent) setStatus("error");
      throw error;
    });
  }, [user, syncServer, loadGuest]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!user) {
        await loadGuest();
        return;
      }
      const rows = readJson(GUEST_KEY, []);
      if (Array.isArray(rows) && rows.length) {
        for (const row of rows) {
          try {
            await api.post("/api/cart", { productId: row.product._id, qty: row.qty, variantSku: row.variantSku || "" });
          } catch {
            continue;
          }
        }
        localStorage.removeItem(GUEST_KEY);
      }
      if (active) await syncServer();
    };
    setStatus("loading");
    run().catch(() => active && setStatus("error"));
    return () => {
      active = false;
      seq.current += 1;
    };
  }, [user, loadGuest, syncServer]);

  const guestMutate = (change) => {
    const rows = readJson(GUEST_KEY, []);
    const next = change(Array.isArray(rows) ? rows : []);
    writeJson(GUEST_KEY, next);
    const nextItems = next.map(toItem);
    setItems(nextItems);
    setStatus("ready");
    return nextItems;
  };

  const addToCart = async (productId, qty, variantSku = "") => {
    if (user) return syncServer("post", "", { productId, qty, variantSku });
    const rows = readJson(GUEST_KEY, []);
    const existing = rows.find((row) => keyOf(row.product._id, row.variantSku) === keyOf(productId, variantSku));
    let product = existing?.product;
    if (!product) {
      const { data } = await api.get("/api/products/" + productId);
      product = snapshot(data.product ?? data);
    }
    const available = availableStock(product, variantSku);
    const wanted = (existing?.qty || 0) + qty;
    if (wanted > available) throw reject(available ? `Only ${available} of ${product.name} available` : `${product.name} is out of stock`);
    const variant = variantSku ? product.variants?.find((v) => v.sku === variantSku) : null;
    return guestMutate((list) =>
      existing
        ? list.map((row) => (row === existing || keyOf(row.product._id, row.variantSku) === keyOf(productId, variantSku) ? { ...row, qty: wanted } : row))
        : [...list, { product, qty: wanted, variantSku, variantName: variant?.name || "" }],
    );
  };

  const updateQuantity = async (id, qty, variantSku = "") => {
    if (user) return syncServer("put", "/" + id, { qty, variantSku });
    const row = readJson(GUEST_KEY, []).find((r) => keyOf(r.product._id, r.variantSku) === keyOf(id, variantSku));
    if (row && qty > availableStock(row.product, variantSku)) throw reject(`Only ${availableStock(row.product, variantSku)} of ${row.product.name} available`);
    return guestMutate((list) => list.map((r) => (keyOf(r.product._id, r.variantSku) === keyOf(id, variantSku) ? { ...r, qty } : r)));
  };

  const removeItem = async (id, variantSku = "") => {
    if (user) return syncServer("delete", "/" + id + (variantSku ? "?variantSku=" + encodeURIComponent(variantSku) : ""));
    return guestMutate((list) => list.filter((r) => keyOf(r.product._id, r.variantSku) !== keyOf(id, variantSku)));
  };

  const clearCart = async () => {
    if (user) return syncServer("delete");
    return guestMutate(() => []);
  };

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + Number(item.product.price) * Number(item.quantity), 0),
    [items],
  );
  const totalItems = useMemo(() => items.reduce((sum, item) => sum + Number(item.quantity), 0), [items]);

  const removeCoupon = useCallback(() => {
    setCoupon(null);
    setCouponNotice("");
    localStorage.removeItem(COUPON_KEY);
  }, []);

  const checkedRef = useRef("");
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const applyCoupon = useCallback(async (code) => {
    const { data } = await api.post("/api/coupons/validate", { code, subtotal });
    const next = { code: data.code, discount: Number(data.discount), freeShipping: Boolean(data.freeShipping), description: data.description || "" };
    checkedRef.current = next.code + ":" + subtotal;
    setCoupon(next);
    setCouponNotice("");
    writeJson(COUPON_KEY, next.code);
    return next;
  }, [subtotal]);

  const savedCode = useRef(readJson(COUPON_KEY, ""));
  const couponCode = coupon?.code || "";

  useEffect(() => {
    if (status !== "ready") return undefined;
    const code = couponCode || savedCode.current;
    savedCode.current = "";
    if (!code) return undefined;
    if (!subtotal) {
      if (couponCode) removeCoupon();
      return undefined;
    }
    if (checkedRef.current === code + ":" + subtotal) return undefined;
    let active = true;
    api
      .post("/api/coupons/validate", { code, subtotal })
      .then(({ data }) => {
        if (!active) return;
        checkedRef.current = data.code + ":" + subtotal;
        setCoupon({ code: data.code, discount: Number(data.discount), freeShipping: Boolean(data.freeShipping), description: data.description || "" });
      })
      .catch((error) => {
        if (!active) return;
        setCouponNotice(error.response?.data?.message || "Coupon removed");
        setCoupon(null);
        localStorage.removeItem(COUPON_KEY);
      });
    return () => {
      active = false;
    };
  }, [subtotal, status, couponCode, removeCoupon]);

  const value = {
    items,
    status,
    subtotal,
    totalItems,
    loadCart,
    addToCart,
    updateQuantity,
    removeItem,
    clearCart,
    drawerOpen,
    openDrawer,
    closeDrawer,
    coupon,
    couponNotice,
    applyCoupon,
    removeCoupon,
  };
  return <Cart.Provider value={value}>{children}</Cart.Provider>;
}
