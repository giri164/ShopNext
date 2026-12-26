import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight, Command, Heart, Home, LayoutDashboard, LogIn, LogOut, Moon, Package, Search, ShoppingBag, Sun, Tag, Truck, UserRound,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useTheme } from "../context/ThemeContext";
import { NAV_GROUPS } from "../utils/catalog";
import { addRecentSearch } from "../utils/searchHistory";

/**
 * Command palette: press Ctrl+K (Cmd+K on a Mac) or "/" anywhere to jump to a
 * page, a category or an action without touching the mouse. Typing also offers
 * "Search for ...", so it doubles as a quick product search.
 *
 * Keyboard: Up/Down move, Enter runs, Esc closes.
 * Accessibility: an input with role="combobox" controlling a role="listbox";
 * the highlighted row is announced through aria-activedescendant.
 */
export default function CommandPalette() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { openDrawer } = useCart();
  const { resolvedMode, toggleMode } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
  }, []);

  // Global shortcuts. "/" is ignored while the person is typing in a field.
  useEffect(() => {
    const onKey = (event) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName || "") || event.target?.isContentEditable;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setOpen(true);
      }
    };
    // Lets other parts of the page (the header button) open the palette.
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("shopnest:command-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("shopnest:command-palette", onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Every command: a label, an icon, extra search words and what to do.
  const commands = useMemo(() => {
    const go = (path) => () => navigate(path);
    const list = [
      { group: "Go to", label: "Home", icon: Home, run: go("/") },
      { group: "Go to", label: "My orders", icon: Package, words: "returns invoice", run: go(user ? "/orders" : "/login") },
      { group: "Go to", label: "Wishlist", icon: Heart, words: "saved", run: go(user ? "/wishlist" : "/login") },
      { group: "Go to", label: "Track an order", icon: Truck, words: "tracking delivery status", run: go("/track-order") },
      { group: "Go to", label: "Compare products", icon: Tag, run: go("/compare") },
      { group: "Go to", label: "Contact and help", icon: Search, words: "support", run: go("/contact") },
      ...NAV_GROUPS.map((g) => ({ group: "Shop by category", label: g.label, icon: ShoppingBag, words: g.category, run: go(`/?category=${encodeURIComponent(g.category)}`) })),
      { group: "Actions", label: "Open my bag", icon: ShoppingBag, words: "cart basket", run: () => openDrawer() },
      { group: "Actions", label: resolvedMode === "dark" ? "Switch to light mode" : "Switch to dark mode", icon: resolvedMode === "dark" ? Sun : Moon, words: "theme appearance", run: toggleMode },
    ];
    if (user) {
      list.push({ group: "Account", label: "Account and addresses", icon: UserRound, words: "profile coins invite", run: go("/account") });
      if (user.isAdmin) {
        for (const [label, path] of [["Dashboard", "dashboard"], ["Products", "products"], ["Orders", "orders"], ["Inventory", "inventory"], ["Coupons", "coupons"], ["Customers", "customers"]]) {
          list.push({ group: "Admin", label: `Admin: ${label}`, icon: LayoutDashboard, words: "manage", run: go(`/admin/${path}`) });
        }
      }
      list.push({ group: "Account", label: "Log out", icon: LogOut, words: "sign out", run: logout });
    } else {
      list.push({ group: "Account", label: "Log in or create an account", icon: LogIn, words: "sign in register google", run: go("/login") });
    }
    return list;
  }, [navigate, user, logout, openDrawer, resolvedMode, toggleMode]);

  // Filter by every typed word; put a "Search for ..." row first when something is typed.
  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = commands.filter((c) => words.every((w) => `${c.label} ${c.words || ""} ${c.group}`.toLowerCase().includes(w)));
    if (!query.trim()) return matches;
    const text = query.trim();
    const search = {
      group: "Search",
      label: `Search for "${text}"`,
      icon: Search,
      run: () => {
        addRecentSearch(text);
        navigate(`/?search=${encodeURIComponent(text)}`);
      },
    };
    return [search, ...matches];
  }, [commands, query, navigate]);

  // Keep the highlighted row inside the list after the results change.
  useEffect(() => {
    setActive((value) => Math.min(value, Math.max(0, results.length - 1)));
  }, [results.length]);

  const choose = (item) => {
    close();
    item?.run();
  };

  const onInputKey = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((value) => (value + 1) % Math.max(1, results.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((value) => (value - 1 + results.length) % Math.max(1, results.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(results[active]);
    } else if (event.key === "Escape") {
      close();
    }
  };

  if (!open) return null;

  let lastGroup = "";
  return (
    <div className="cmdk-root" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div className="cmdk-panel">
        <div className="cmdk-input">
          <Command size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => { setQuery(event.target.value); setActive(0); }}
            onKeyDown={onInputKey}
            placeholder="Type a page, a category or something to search"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={results[active] ? `cmdk-${active}` : undefined}
            aria-label="Command palette search"
            autoComplete="off"
          />
          <kbd>Esc</kbd>
        </div>
        <ul id="cmdk-list" role="listbox" className="cmdk-list">
          {results.length === 0 && <li className="cmdk-empty">Nothing matches &ldquo;{query}&rdquo;.</li>}
          {results.map((item, index) => {
            const Icon = item.icon;
            const heading = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <li key={`${item.group}-${item.label}`} role="presentation">
                {heading && <p className="cmdk-group">{heading}</p>}
                <button
                  type="button"
                  id={`cmdk-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className="cmdk-item"
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(item)}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{item.label}</span>
                  {index === active && <ArrowRight size={15} aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="cmdk-hint"><kbd>↑</kbd> <kbd>↓</kbd> to move, <kbd>Enter</kbd> to open, <kbd>Ctrl</kbd> + <kbd>K</kbd> anywhere</p>
      </div>
    </div>
  );
}
