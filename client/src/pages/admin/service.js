/**
 * Data layer of the admin screens. Every function calls the API in real mode and
 * works on a browser-stored copy of the catalogue and orders in demo mode, so the
 * admin console can be shown without a server.
 */
import api, { preview } from "../../api/axios";
import { cancelOrder, demoAdvance, demoOrders, normalizeOrder } from "../../api/orders";
import { downloadBlob } from "../../utils/helpers";
import { normalizeProduct, PRODUCT_COLUMNS } from "../../utils/productInput";
import { toCsv } from "../../utils/csv";

// The most helpful message from a failed request.
export const message = (e) => e.response?.data?.message || e.message;

// Page of products with optional search and category filter.
export async function products(search, page, category = "") {
  return (await api.get("/api/products", { params: { search, page, limit: 10, ...(category ? { category } : {}) } })).data;
}

// One product with all fields for the edit form.
export async function details(id) {
  return (await api.get("/api/products/" + id)).data;
}

// Create, update or delete (payload null) a product.
export async function changeProduct(id, data) {
  if (!preview) {
    if (!data) return api.delete("/api/products/" + id);
    return id ? api.put("/api/products/" + id, data) : api.post("/api/products", data);
  }
  const { default: catalog } = await import("../../api/catalog.json");
  const i = catalog.findIndex((p) => p._id === id);
  if (id && i < 0) throw Error("Product missing");
  if (!id) catalog.unshift({ ...data, _id: "demo-" + Date.now(), rating: 0, numReviews: 0 });
  else if (data) Object.assign(catalog[i], data);
  else {
    catalog[i].stock = 0;
    catalog.splice(i, 1);
  }
  localStorage.setItem("shopnest_admin_products_v3", JSON.stringify(catalog));
}

const clean = (filters) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== "" && value != null));

function demoFilter(rows, filters) {
  const search = String(filters.search || "").trim().toLowerCase();
  return rows.filter((order) => {
    if (filters.status && order.status !== filters.status) return false;
    if (filters.method && order.payment?.method !== filters.method) return false;
    if (filters.paymentStatus && order.payment?.status !== filters.paymentStatus) return false;
    if (filters.returnStatus === "ANY" && !order.returnRequest?.status) return false;
    if (filters.returnStatus && filters.returnStatus !== "ANY" && order.returnRequest?.status !== filters.returnStatus) return false;
    if (filters.start && order.createdAt < +new Date(filters.start + "T00:00:00")) return false;
    if (filters.end && order.createdAt > +new Date(filters.end + "T23:59:59")) return false;
    if (!search) return true;
    const a = order.shippingAddress || {};
    return [order.orderNo, order.id, a.fullName, a.phone].some((value) => String(value || "").toLowerCase().includes(search));
  });
}

// Orders for the admin list with the chosen filters.
export async function orders(filters, page) {
  if (!preview) {
    const { data } = await api.get("/api/orders", { params: { page, ...clean(filters) } });
    return { ...data, orders: data.orders.map(normalizeOrder) };
  }
  const all = demoFilter(demoOrders(), filters);
  return { orders: all.slice((page - 1) * 10, page * 10), pages: Math.max(1, Math.ceil(all.length / 10)), total: all.length };
}

// Move an order to its next status.
export async function transition(id, status, note = "") {
  if (status === "CANCELLED") return cancelOrder(id, note || "Cancelled by admin");
  if (!preview) return api.put("/api/orders/" + id + "/status", { status, note });
  return demoAdvance(id, status, note);
}

const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[",\n\r]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
};

// Download the orders CSV.
export async function exportOrders(filters) {
  if (!preview) {
    const response = await api.get("/api/admin/orders.csv", { params: clean(filters), responseType: "blob" });
    downloadBlob(response.data, `shopnest-orders-${new Date().toISOString().slice(0, 10)}.csv`);
    return;
  }
  const rows = demoFilter(demoOrders(), filters);
  const head = ["Order no", "Placed", "Customer", "Phone", "Status", "Payment method", "Payment status", "Items", "Total"];
  const lines = rows.map((o) => [
    o.orderNo,
    new Date(o.createdAt).toISOString(),
    o.shippingAddress?.fullName,
    o.shippingAddress?.phone,
    o.status,
    o.payment?.method,
    o.payment?.status,
    o.items.map((i) => `${i.name} x${i.quantity}`).join("; "),
    o.total,
  ]);
  const text = "﻿" + [head, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n");
  downloadBlob(new Blob([text], { type: "text/csv;charset=utf-8" }), "shopnest-orders-demo.csv");
}

// Download the subscribers CSV.
export async function exportSubscribers() {
  if (!preview) {
    const response = await api.get("/api/admin/subscribers.csv", { responseType: "blob" });
    downloadBlob(response.data, `shopnest-subscribers-${new Date().toISOString().slice(0, 10)}.csv`);
    return;
  }
  const { data } = await api.get("/api/admin/subscribers");
  const text = "﻿Email,Source,Subscribed\r\n" + data.subscribers.map((s) => [s.email, s.source, s.createdAt].map(csvCell).join(",")).join("\r\n");
  downloadBlob(new Blob([text], { type: "text/csv;charset=utf-8" }), "shopnest-subscribers-demo.csv");
}

const saveCatalog = (catalog) => localStorage.setItem("shopnest_admin_products_v3", JSON.stringify(catalog));

// Send products to the bulk import in batches and report created, skipped and rejected rows.
export async function importProducts(list) {
  if (!preview) {
    const { data } = await api.post("/api/products/bulk", { products: list });
    return data;
  }
  const { default: catalog } = await import("../../api/catalog.json");
  const names = new Set(catalog.map((p) => p.name));
  const errors = [];
  const skipped = [];
  let created = 0;
  list.forEach((row, index) => {
    const { data, errors: problems } = normalizeProduct(row);
    if (problems.length) return errors.push({ row: index + 1, name: String(row?.name || "").slice(0, 80), message: problems.join("; ") });
    if (names.has(data.name)) return skipped.push({ row: index + 1, name: data.name, message: "A product with this name already exists" });
    names.add(data.name);
    catalog.push({ ...data, _id: "demo-" + Date.now() + "-" + created, rating: 0, numReviews: 0 });
    created += 1;
  });
  if (created) saveCatalog(catalog);
  return { created, skipped, errors };
}

// Change price (percent) or stock for many selected products.
export async function bulkChange(ids, change) {
  if (!preview) {
    const { data } = await api.put("/api/products/bulk", { ids, ...change });
    return data;
  }
  const { default: catalog } = await import("../../api/catalog.json");
  const chosen = new Set(ids);
  const factor = change.priceChangePercent ? 1 + Number(change.priceChangePercent) / 100 : 1;
  let modified = 0;
  catalog.forEach((p) => {
    if (!chosen.has(p._id)) return;
    if (change.priceChangePercent) {
      p.price = Math.max(1, Math.round(p.price * factor));
      if (p.mrp > 0) p.mrp = Math.max(1, Math.round(p.mrp * factor));
      (p.variants || []).forEach((v) => {
        if (v.price > 0) v.price = Math.round(v.price * factor);
      });
    }
    if (change.stock !== undefined && change.stock !== "") {
      const stock = Number(change.stock);
      (p.variants || []).forEach((v) => {
        v.stock = stock;
      });
      p.stock = p.variants?.length ? stock * p.variants.length : stock;
    }
    modified += 1;
  });
  saveCatalog(catalog);
  return { matched: ids.length, modified };
}

// Delete many selected products.
export async function bulkRemove(ids) {
  if (!preview) {
    const { data } = await api.delete("/api/products/bulk", { data: { ids } });
    return data;
  }
  const { default: catalog } = await import("../../api/catalog.json");
  const chosen = new Set(ids);
  let deleted = 0;
  for (let i = catalog.length - 1; i >= 0; i -= 1) {
    if (chosen.has(catalog[i]._id)) {
      catalog.splice(i, 1);
      deleted += 1;
    }
  }
  saveCatalog(catalog);
  return { deleted };
}

// Flatten a product into one CSV row.
export function productRow(p) {
  return [
    p.name, p.brand, p.category, p.price, p.mrp ?? p.price, p.stock, p.image || "", p.description || "",
    (p.highlights || []).join(" | "), (p.tags || []).join(" | "), p.howToUse || "", p.ingredients || "",
    p.variants?.length ? JSON.stringify(p.variants) : "",
  ];
}

// Download the whole catalogue as CSV.
export async function exportCatalog() {
  if (!preview) {
    const response = await api.get("/api/admin/products.csv", { responseType: "blob" });
    downloadBlob(response.data, "shopnest-products-" + new Date().toISOString().slice(0, 10) + ".csv");
    return;
  }
  const { default: catalog } = await import("../../api/catalog.json");
  downloadBlob(new Blob([toCsv(PRODUCT_COLUMNS, catalog.map(productRow))], { type: "text/csv;charset=utf-8" }), "shopnest-products-demo.csv");
}

// Download an empty CSV with the right columns and one example row.
export function downloadTemplate() {
  const sample = ["Example Vitamin C Serum", "Aurelle", "Skincare", 499, 699, 50, "/shopnest-products/beauty/vitamin-c-glow-serum.svg", "A bright, lightweight serum for everyday glow.", "Dermatologist tested | Fragrance free", "New | Vegan", "Apply 3 drops on clean skin.", "Vitamin C, hyaluronic acid", ""];
  downloadBlob(new Blob([toCsv(PRODUCT_COLUMNS, [sample])], { type: "text/csv;charset=utf-8" }), "shopnest-products-template.csv");
}
