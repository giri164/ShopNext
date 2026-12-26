/**
 * Phone-only bottom bar: Home, Shop (category sheet), Wishlist, Bag and Account.
 */
import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Grid2x2, Heart, House, ShoppingBag, UserRound, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { CATEGORIES } from "../utils/catalog";

export default function BottomNav() {
  const { user } = useAuth();
  const { totalItems, openDrawer } = useCart();
  const { pathname } = useLocation();
  const [sheet, setSheet] = useState(false);

  if (pathname.startsWith("/admin") || pathname.startsWith("/checkout") || pathname.startsWith("/pay/") || pathname.includes("/invoice")) return null;

  const tab = "bottom-tab";
  return (
    <>
      {sheet && (
        <div className="sheet-root" role="presentation">
          <button type="button" aria-label="Close categories" className="drawer-backdrop" onClick={() => setSheet(false)} tabIndex={-1} />
          <div role="dialog" aria-modal="true" aria-label="Shop by category" className="sheet-panel">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-secondary">Shop by category</h2>
              <button type="button" aria-label="Close" onClick={() => setSheet(false)} className="nav-icon-btn inline-flex"><X size={20} /></button>
            </div>
            <div className="sheet-grid">
              {CATEGORIES.map((category) => (
                <Link key={category.name} to={`/?category=${encodeURIComponent(category.name)}`} onClick={() => setSheet(false)} className="sheet-cat">
                  <span style={{ background: category.tint }}><img src={category.image} alt="" /></span>
                  {category.short || category.name}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
      <nav className="bottom-nav" aria-label="Quick navigation">
        <NavLink to="/" end className={({ isActive }) => `${tab} ${isActive ? "is-active" : ""}`}><House size={21} /><span>Home</span></NavLink>
        <button type="button" className={`${tab} ${sheet ? "is-active" : ""}`} onClick={() => setSheet(true)}><Grid2x2 size={21} /><span>Shop</span></button>
        <NavLink to="/wishlist" className={({ isActive }) => `${tab} ${isActive ? "is-active" : ""}`}><Heart size={21} /><span>Wishlist</span></NavLink>
        <button type="button" className={`${tab} relative`} onClick={openDrawer} aria-label="Open bag">
          <ShoppingBag size={21} />
          {totalItems > 0 && <b className="bottom-badge">{totalItems}</b>}
          <span>Bag</span>
        </button>
        <NavLink to={user ? "/account" : "/login"} className={({ isActive }) => `${tab} ${isActive ? "is-active" : ""}`}><UserRound size={21} /><span>{user ? "Account" : "Log in"}</span></NavLink>
      </nav>
    </>
  );
}
