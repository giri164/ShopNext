/**
 * Recent and trending searches shown when the search box is focused.
 * Recent searches live in localStorage (the last few, newest first).
 */
const KEY = "shopnest_searches_v1";
const LIMIT = 6;

export const TRENDING_SEARCHES = ["Vitamin C serum", "Sunscreen", "Smartphone", "Headphones", "Lipstick", "Sneakers", "Perfume", "Laptop"];

// The saved recent searches.
export function getRecentSearches() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved.filter((item) => typeof item === "string").slice(0, LIMIT) : [];
  } catch {
    return [];
  }
}

// Remember a search, moving duplicates to the front.
export function addRecentSearch(term) {
  const value = String(term || "").trim();
  if (value.length < 2) return;
  const next = [value, ...getRecentSearches().filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(0, LIMIT);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return;
  }
}

// Forget all recent searches.
export function clearRecentSearches() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    return;
  }
}
