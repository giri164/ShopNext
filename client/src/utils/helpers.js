/**
 * Small shared helpers: price formatting, stock and image lookups, cart totals,
 * error messages and file downloads.
 */
import { productPhoto } from "./productPhotos";
// Format a number as Indian rupees (Rs 1,299).
export const formatPrice = (n) => {
  const value = Number(n);
  return (
    "₹" +
    value.toLocaleString("en-IN", {
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
};

export const FREE_SHIPPING_MIN = 500;

export const LOW_STOCK_LIMIT = 5;

// Total units in stock (variants summed).
export const getProductStock = (p) =>
  Number(p.stock ?? p.countInStock ?? 0);

export const getProductImage = productPhoto;

// Delivery fee for a subtotal under the free-delivery limit.
export const getShipping = (n) =>
  n && n < FREE_SHIPPING_MIN ? 40 : 0;

// The most helpful message from a failed request.
export const getErrorMessage = (e, fallback) =>
  e.response?.data?.message ||
  fallback ||
  e.message ||
  "Something went wrong";

// Item count, subtotal and delivery for the bag.
export function getCartTotals(items, config = {}) {
  const totalItems = items.reduce(
    (sum, item) => sum + Number(item.quantity),
    0
  );

  const subtotal = items.reduce(
    (sum, item) =>
      sum + Number(item.product.price) * Number(item.quantity),
    0
  );

  const min = config.freeShippingMin ?? FREE_SHIPPING_MIN;
  const fee = config.shippingFee ?? 40;
  const shipping = subtotal && subtotal < min ? fee : 0;

  const grandTotal = subtotal + shipping;

  return {
    totalItems,
    subtotal,
    shipping,
    grandTotal,
  };
}

// A warning for a bag line (out of stock, only N left) or null.
export function getItemIssue(product, quantity, variantSku = "") {
  if (!product) {
    return {
      blocking: true,
      text: "Product unavailable.",
    };
  }

  const variant = variantSku
    ? product.variants?.find((item) => item.sku === variantSku)
    : null;
  const stock = variant ? Number(variant.stock || 0) : getProductStock(product);

  if (stock <= 0) {
    return {
      blocking: true,
      text: "Out of stock.",
    };
  }

  if (quantity > stock) {
    return {
      blocking: true,
      text: `Only ${stock} items available.`,
    };
  }

  if (!Number.isInteger(Number(quantity)) || quantity < 1) {
    return {
      blocking: true,
      text: "Invalid quantity.",
    };
  }

  if (stock <= LOW_STOCK_LIMIT) {
    return {
      blocking: false,
      text: `Only ${stock} left in stock.`,
    };
  }

  return null;
}
// Save a Blob as a file download.
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
