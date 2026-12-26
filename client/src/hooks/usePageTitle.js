/**
 * Sets document.title for each route (for example 'My orders | ShopNest').
 */
import { useEffect } from "react";

const BASE = "ShopNest";

const TITLES = [
  [/^\/cart/, "Your bag"],
  [/^\/checkout/, "Checkout"],
  [/^\/pay\//, "Payment"],
  [/^\/orders\/[^/]+\/invoice/, "Invoice"],
  [/^\/orders/, "My orders"],
  [/^\/track-order/, "Track your order"],
  [/^\/wishlist/, "Wishlist"],
  [/^\/compare/, "Compare products"],
  [/^\/account/, "My account"],
  [/^\/login/, "Log in"],
  [/^\/register/, "Create account"],
  [/^\/forgot-password/, "Reset password"],
  [/^\/contact/, "Contact us"],
  [/^\/about/, "About us"],
  [/^\/policy\//, "Policies"],
  [/^\/admin/, "Admin"],
];

export function pageTitleFor(pathname) {
  const match = TITLES.find(([pattern]) => pattern.test(pathname));
  return match ? `${match[1]} | ${BASE}` : `${BASE}: everyday shopping, delivered`;
}

export default function usePageTitle(pathname) {
  useEffect(() => {
    if (pathname.startsWith("/product/")) return;
    document.title = pageTitleFor(pathname);
  }, [pathname]);
}
