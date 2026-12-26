/**
 * 'Save for later': bag items parked outside the bag, kept in this browser (localStorage).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const KEY = "shopnest_saved_v1";
const SavedContext = createContext(null);

// Read the saved items.
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export const savedKey = (id, variantSku = "") => `${id}|${variantSku}`;

// Provides the saved list and move-to-bag / save-for-later actions.
export function SavedProvider({ children }) {
  const [items, setItems] = useState(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      return;
    }
  }, [items]);

  const add = useCallback((entry) => {
    const key = savedKey(entry.id, entry.variantSku);
    setItems((current) => [{ ...entry, key, savedAt: Date.now() }, ...current.filter((item) => item.key !== key)].slice(0, 30));
  }, []);

  const remove = useCallback((key) => setItems((current) => current.filter((item) => item.key !== key)), []);

  const value = useMemo(() => ({ items, add, remove }), [items, add, remove]);
  return <SavedContext.Provider value={value}>{children}</SavedContext.Provider>;
}

// Hook to use the saved list.
export function useSaved() {
  const value = useContext(SavedContext);
  if (!value) throw new Error("useSaved must be used inside SavedProvider");
  return value;
}
