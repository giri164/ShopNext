/**
 * Product comparison list: up to four products, remembered in localStorage so it
 * survives page changes. The tray (components/CompareTray.jsx) and the compare page read it.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { productId } from "../utils/catalog";
import { getProductImage, getProductStock } from "../utils/helpers";

export const COMPARE_LIMIT = 4;
const KEY = "shopnest_compare_v1";
const CompareContext = createContext(null);

// Read the saved list.
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved.slice(0, COMPARE_LIMIT) : [];
  } catch {
    return [];
  }
}

// Keep only the fields the compare table needs.
function snapshot(product) {
  return {
    _id: String(productId(product)),
    name: product.name,
    brand: product.brand || "",
    price: Number(product.price) || 0,
    mrp: Number(product.mrp) || 0,
    image: getProductImage(product),
    category: product.category || "",
    rating: Number(product.rating) || 0,
    numReviews: Number(product.numReviews) || 0,
    stock: getProductStock(product),
  };
}

// Provides the list and add/remove/toggle/clear helpers.
export function CompareProvider({ children }) {
  const [items, setItems] = useState(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      return;
    }
  }, [items]);

  const has = useCallback((id) => items.some((item) => item._id === String(id)), [items]);

  const toggle = useCallback(
    (product) => {
      const id = String(productId(product));
      if (items.some((item) => item._id === id)) {
        setItems((current) => current.filter((item) => item._id !== id));
        return "removed";
      }
      if (items.length >= COMPARE_LIMIT) return "full";
      setItems((current) => [...current, snapshot(product)]);
      return "added";
    },
    [items],
  );

  const remove = useCallback((id) => setItems((current) => current.filter((item) => item._id !== String(id))), []);
  const clear = useCallback(() => setItems([]), []);

  const value = useMemo(() => ({ items, has, toggle, remove, clear }), [items, has, toggle, remove, clear]);
  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

// Hook to use the compare list.
export function useCompare() {
  const value = useContext(CompareContext);
  if (!value) throw new Error("useCompare must be used inside CompareProvider");
  return value;
}
