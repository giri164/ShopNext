/**
 * Remembers the price of each wishlist item when it was saved, so the wishlist and the
 * notification bell can show 'price dropped' when the current price is lower.
 */
const KEY = "shopnest_wish_prices_v1";

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

function write(map) {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    return;
  }
}

export function rememberPrice(id, price) {
  const map = read();
  map[String(id)] = Number(price);
  write(map);
}

export function forgetPrice(id) {
  const map = read();
  delete map[String(id)];
  write(map);
}

export function baseline(products) {
  const map = read();
  let changed = false;
  products.forEach((p) => {
    const id = String(p._id ?? p.id);
    if (map[id] === undefined) {
      map[id] = Number(p.price);
      changed = true;
    }
  });
  if (changed) write(map);
}

export function priceDrop(id, price) {
  const was = read()[String(id)];
  return was !== undefined && was > Number(price) ? { was, drop: was - Number(price) } : null;
}
