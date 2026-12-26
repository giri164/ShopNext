
/**
 * App shell: the fixed header (offers strip, search, navigation, admin menu),
 * the routes, and the always-available overlays (bag drawer, compare tray,
 * command palette, bottom bar on phones).
 *
 * Every page renders inside <main>. Routes that need a signed-in user are wrapped
 * by `protectedPage`, which redirects to /login and remembers where to return.
 */
import {
  Link,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useCart } from "./context/CartContext";
import { useAuth } from "./context/AuthContext";
import { preview } from "./api/axios";
import {
  ChevronDown,
  Command,
  Heart,
  MapPin,
  Search,
  ShoppingCart,
  UserRound,
} from "lucide-react";
import usePageTitle from "./hooks/usePageTitle";
import { addRecentSearch } from "./utils/searchHistory";
import { NAV_GROUPS } from "./utils/catalog";
import { rememberReferral } from "./utils/referral";
import useFixedHeader from "./hooks/useFixedHeader";
import { isHeaderless } from "./utils/headerless";

import Home from "./pages/HomePage";
import Login from "./pages/LoginPage";
import Register from "./pages/RegisterPage";
import Product from "./pages/ProductPage";
import Cart from "./pages/CartPage";
import Wishlist from "./pages/WishlistPage";
import ForgotPassword from "./pages/ForgotPasswordPage";
import SearchSuggestions from "./components/SearchSuggestions";

const Checkout = lazy(() => import("./pages/Checkout"));
const Payment = lazy(() => import("./pages/Payment"));
const Orders = lazy(() => import("./pages/Orders"));
const TrackOrder = lazy(() => import("./pages/TrackOrderPage"));
const Account = lazy(() => import("./pages/AccountPage"));
const Contact = lazy(() => import("./pages/ContactPage"));
const Policy = lazy(() => import("./pages/PolicyPage"));
const About = lazy(() => import("./pages/AboutPage"));
const Admin = lazy(() => import("./pages/admin/Admin"));
const Invoice = lazy(() => import("./pages/InvoicePage"));
const Compare = lazy(() => import("./pages/ComparePage"));
const NotFound = lazy(() => import("./pages/NotFoundPage"));

import CartDrawer from "./components/CartDrawer";
import PromoStrip from "./components/PromoStrip";
import Footer from "./components/Footer";
import Logo from "./components/Logo";
import ThemeSwitcher from "./components/ThemeSwitcher";
import ThemeToggle from "./components/ThemeToggle";
import NotificationBell from "./components/NotificationBell";
import VoiceSearchButton from "./components/VoiceSearchButton";
import CompareTray from "./components/CompareTray";
import BottomNav from "./components/BottomNav";
import BackToTop from "./components/BackToTop";
import CommandPalette from "./components/CommandPalette";
import ErrorBoundary from "./components/ErrorBoundary";
import NetworkBanner from "./components/NetworkBanner";

function Cube() {
  return (
    <span className="cube-scene" aria-hidden="true">
      <span className="cube">
        {["front", "back", "right", "left", "top", "bottom"].map((face) => (
          <i key={face} className={"cube-" + face} />
        ))}
      </span>
    </span>
  );
}

// Demo-mode only: a page that always crashes, to show the error boundary in action
// (route /__crash). It is not registered in real builds.
function CrashDemo() {
  throw new Error("Demonstration crash: this route exists only in demo mode");
}

// The administrator's section menu. One row that scrolls sideways when it does not fit.
function AdminBar({ className = "" }) {
  const links = [
    ["Dashboard", "dashboard"], ["Inventory", "inventory"], ["Products", "products"], ["Orders", "orders"],
    ["Customers", "customers"], ["Coupons", "coupons"], ["Inbox", "inbox"], ["Subscribers", "subscribers"],
  ];
  return (
    <div className={`bg-linear-to-r from-[rgb(var(--deep-2))] via-[rgb(var(--deep))] to-[rgb(var(--deep-2))] text-white shadow-lg ${className}`}>
      <div className="hide-scrollbar mx-auto flex max-w-7xl items-center gap-5 overflow-x-auto whitespace-nowrap px-4 py-3 text-sm">
        <strong>Admin</strong>
        {links.map(([label, path]) => (
          <Link key={path} to={`/admin/${path}`}>{label}</Link>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const { user, logout } = useAuth();
  const { items, openDrawer } = useCart();
  const location = useLocation();
  const navigate = useNavigate();

  usePageTitle(location.pathname);

  // Fixed header: the hook measures it and publishes --header-full / --promo-h / --header-h
  // (see hooks/useFixedHeader.js). The admin bar changes its height, so it is watched too.
  const headerRef = useRef(null);
  const promoRef = useRef(null);
  // The login and create-account pages have no header at all (only the app name, drawn by
  // AuthLayout). `headerless` is watched so the hook re-measures when the header comes back.
  const headerless = isHeaderless(location.pathname);
  useFixedHeader(headerRef, promoRef, [user?.isAdmin, headerless]);

  // A shared invite link (?ref=CODE) is remembered until the visitor signs up.
  useEffect(() => {
    rememberReferral(location.search);
  }, [location.search]);

  const [searchFocused, setSearchFocused] = useState(false);
  const [searchText, setSearchText] = useState(
    () => new URLSearchParams(location.search).get("search") || ""
  );

  useEffect(() => {
    setSearchText(new URLSearchParams(location.search).get("search") || "");
  }, [location.search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (location.pathname !== "/") return;

      const next = new URLSearchParams(location.search);

      if (searchText.trim()) {
        next.set("search", searchText.trim());
      } else {
        next.delete("search");
      }

      const nextUrl = `${location.pathname}${next.toString() ? `?${next}` : ""}`;
      const currentUrl = `${location.pathname}${location.search}`;

      if (nextUrl !== currentUrl) {
        navigate(nextUrl, { replace: true });
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [searchText, location.pathname, location.search, navigate]);

  const protectedPage = (page) =>
    user ? page : <Navigate to="/login" state={{ from: location }} replace />;

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-primary"
      >
        Skip to content
      </a>

      {/* The whole top block is one fixed <header>. Only the offers strip inside
          `site-header-promo` slides away on scroll; the navigation stays put. */}
      {headerless ? (
        // Login / create account: no header, no spacer, no admin bar. Only the offline notice
        // stays, because a failed sign-in is confusing without it.
        <NetworkBanner />
      ) : (
      <>
      <header ref={headerRef} className="site-header">
        <div ref={promoRef} className="site-header-promo">
          {preview && (
            <div className="text-center py-2 bg-amber-100 text-sm px-3">
              Preview - Sample products and simulated login. Use fictional details only.
            </div>
          )}

          <PromoStrip />
        </div>

      <nav
        aria-label="Main navigation"
        className="nav-3d text-white"
      >
        <div className="mx-auto max-w-[1500px] px-3 py-3 sm:px-5 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 md:flex-nowrap lg:gap-5">
            <Link
              className="flex shrink-0 items-center gap-2.5 text-xl font-black tracking-tight sm:text-2xl"
              to="/"
              aria-label="ShopNest home"
            >
              <Cube />
              <span>
                Shop<span className="text-gradient">Nest</span>
              </span>
            </Link>

            <div className="hidden items-center gap-1 text-xs leading-tight text-muted md:flex">
              <MapPin size={18} className="text-primary" />
              <div>
                <span className="block text-muted">Deliver to</span>
                <strong className="text-sm text-ink">India</strong>
              </div>
            </div>

            <div className="relative order-last min-w-0 basis-full md:order-none md:basis-0 md:flex-1">
              <form
                role="search"
                className="nav-search flex min-w-0 flex-1 overflow-hidden rounded-2xl ring-2 ring-transparent transition focus-within:ring-violet-300"
                onSubmit={(event) => {
                  event.preventDefault();
                  const value = event.currentTarget.elements.search.value.trim();

                  setSearchFocused(false);

                  if (value) {
                    addRecentSearch(value);
                  }

                  navigate(
                    value ? "/?search=" + encodeURIComponent(value) : "/"
                  );
                }}
              >
                <input
                  className="min-w-0 flex-1 px-4 py-2.5 text-sm text-slate-900 outline-none"
                  name="search"
                  value={searchText}
                  onChange={(event) => {
                    setSearchText(event.target.value);
                    setSearchFocused(true);
                  }}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setSearchFocused(false);
                  }}
                  autoComplete="off"
                  placeholder="Search ShopNest"
                  aria-label="Search products"
                />

                <VoiceSearchButton
                  onResult={(text) => {
                    setSearchText(text);
                    setSearchFocused(false);
                    addRecentSearch(text);
                    navigate("/?search=" + encodeURIComponent(text));
                  }}
                />

                <button
                  type="submit"
                  aria-label="Search"
                  className="m-1 flex w-11 shrink-0 items-center justify-center rounded-xl text-white transition hover:brightness-110"
                >
                  <Search size={20} />
                </button>
              </form>

              <SearchSuggestions
                query={searchText}
                open={searchFocused}
                onPick={() => setSearchFocused(false)}
              />
            </div>

            {user && (
              <Link
                to="/account"
                className="hidden items-center gap-2 leading-tight lg:flex"
              >
                {user.avatar ? (
                  // Google profile picture; no-referrer avoids hot-link blocking.
                  <img src={user.avatar} alt="" referrerPolicy="no-referrer" className="header-avatar" />
                ) : (
                  <UserRound size={22} className="text-primary" />
                )}
                <span>
                  <span className="block text-xs text-muted">
                    Hello, {user.name?.split(" ")[0] || "there"}
                  </span>
                  <strong className="text-sm">Account</strong>
                </span>
              </Link>
            )}

            {user ? (
              <Link to="/orders" className="hidden leading-tight md:block">
                <span className="block text-xs text-muted">Returns</span>
                <strong className="text-sm whitespace-nowrap">
                  &amp; Orders
                </strong>
              </Link>
            ) : (
              <Link to="/login" className="hidden leading-tight md:block">
                <span className="block text-xs text-muted">Hello, sign in</span>
                <strong className="flex items-center text-sm">
                  Account <ChevronDown size={13} />
                </strong>
              </Link>
            )}

            <button
              type="button"
              aria-label="Open command palette"
              title="Quick navigation (Ctrl+K)"
              className="nav-icon-btn hidden lg:inline-flex"
              onClick={() => window.dispatchEvent(new Event("shopnest:command-palette"))}
            >
              <Command size={18} />
            </button>
            <ThemeToggle className="ml-auto md:ml-0" />
            <ThemeSwitcher />
            <NotificationBell enabled={Boolean(user)} />

            {user && (
              <Link
                to="/wishlist"
                aria-label="Wishlist"
                className="nav-icon-btn hidden sm:inline-flex"
              >
                <Heart size={21} />
              </Link>
            )}

            <Link
              className="relative flex shrink-0 items-center gap-1 nav-icon-btn !px-2 !py-1"
              to="/cart"
              aria-label="Open bag"
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                openDrawer();
              }}
            >
              <ShoppingCart size={29} />
              <span className="cart-badge absolute left-4 top-[-5px] flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold">
                {items.reduce((sum, item) => sum + item.quantity, 0)}
              </span>
              <span className="hidden text-sm font-bold sm:inline">Bag</span>
            </Link>
          </div>

          <div className="mt-3 flex items-center gap-1 overflow-x-auto text-xs font-semibold hide-scrollbar sm:text-sm">
            <Link to="/" className="nav-link shrink-0">
              Home
            </Link>

            {NAV_GROUPS.map((group) => (
              <Link
                key={group.category}
                to={`/?category=${encodeURIComponent(group.category)}`}
                className="nav-link shrink-0"
              >
                {group.label}
              </Link>
            ))}

            <Link to="/?tag=New&sort=newest" className="nav-link shrink-0 text-accent">
              New
            </Link>
            <Link to="/track-order" className="nav-link shrink-0">
              Track Order
            </Link>
            <Link to="/contact" className="nav-link shrink-0">
              Help
            </Link>

            {user && (
              <button
                type="button"
                onClick={logout}
                className="nav-link shrink-0"
              >
                Log out
              </button>
            )}
          </div>
        </div>
      </nav>

      <NetworkBanner />

      {/* Admin menu inside the fixed header on tablets and desktops. */}
      {user?.isAdmin === true && <AdminBar className="hidden md:block" />}
      </header>

      {/* Takes the header's place in the page flow so content starts below it. */}
      <div className="site-header-spacer" aria-hidden="true" />

      {/* On phones the fixed header stays slim, so the admin menu scrolls with the page instead. */}
      {user?.isAdmin === true && <AdminBar className="md:hidden" />}
      </>
      )}

      <main id="main-content">
        {/* A crash inside a page shows a message here; the header stays usable.
            The key resets the boundary when the visitor navigates away. */}
        <ErrorBoundary key={location.pathname}>
        <Suspense
          fallback={
            <div
              role="status"
              className="grid min-h-[50vh] place-items-center text-primary"
            >
              <span className="h-9 w-9 animate-spin rounded-full border-4 border-violet-200 border-t-primary" />
            </div>
          }
        >
          <Routes>
            {preview && <Route path="/__crash" element={<CrashDemo />} />}
            <Route path="/track" element={<Navigate to="/track-order" replace />} />
            <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />

            <Route
              path="/admin/dashboard"
              element={protectedPage(<Admin key="dashboard" section="dashboard" />)}
            />
            <Route
              path="/admin/inventory"
              element={protectedPage(<Admin key="inventory" section="inventory" />)}
            />
            <Route
              path="/admin/customers"
              element={protectedPage(<Admin key="customers" section="customers" />)}
            />
            <Route
              path="/admin/products"
              element={protectedPage(<Admin key="products" section="products" />)}
            />
            <Route
              path="/admin/orders"
              element={protectedPage(<Admin key="orders" section="orders" />)}
            />
            <Route
              path="/admin/coupons"
              element={protectedPage(<Admin key="coupons" section="coupons" />)}
            />
            <Route
              path="/admin/inbox"
              element={protectedPage(<Admin key="inbox" section="inbox" />)}
            />
            <Route
              path="/admin/subscribers"
              element={protectedPage(<Admin key="subscribers" section="subscribers" />)}
            />

            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />

            <Route
              path="/account"
              element={protectedPage(<Account />)}
            />

            <Route
              path="/track-order"
              element={<TrackOrder key={location.pathname} />}
            />
            <Route
              path="/track-order/:id"
              element={<TrackOrder key={location.pathname} />}
            />

            <Route
              path="/product/:id"
              element={<Product key={location.pathname} />}
            />

            <Route path="/cart" element={protectedPage(<Cart />)} />
            <Route path="/compare" element={<Compare />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/about" element={<About />} />
            <Route path="/policy/:slug" element={<Policy />} />

            <Route
              path="/checkout"
              element={protectedPage(<Checkout />)}
            />
            <Route
              path="/pay/:id"
              element={protectedPage(<Payment key={location.pathname} />)}
            />
            <Route
              path="/orders"
              element={protectedPage(<Orders key="history" />)}
            />
            <Route
              path="/orders/:id"
              element={protectedPage(<Orders key={location.pathname} />)}
            />
            <Route
              path="/orders/:id/invoice"
              element={protectedPage(<Invoice />)}
            />
            <Route
              path="/wishlist"
              element={protectedPage(<Wishlist />)}
            />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
        </ErrorBoundary>
      </main>

      <Footer brand={<Logo size={38} className="footer-logo" />} />
      <CartDrawer />
      <CompareTray />
      <CommandPalette />
      {/* The phone tab bar is navigation too, so it is hidden on the login / sign-up pages. */}
      {!headerless && <BottomNav />}
      <BackToTop />
    </>
  );
}
