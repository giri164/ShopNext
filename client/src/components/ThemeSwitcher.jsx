/**
 * Palette button in the header: opens the panel with the five colour themes and Light / Dark / Auto.
 */
import { useEffect, useRef, useState } from "react";
import { Check, Monitor, Moon, Palette, Sun } from "lucide-react";
import { MODES, PALETTES, useTheme } from "../context/ThemeContext";

const MODE_ICONS = { light: Sun, dark: Moon, auto: Monitor };

export default function ThemeSwitcher({ className = "" }) {
  const { palette, mode, setPalette, setMode } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label="Change theme"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="nav-icon-btn inline-flex"
      >
        <Palette size={21} />
      </button>
      {open && (
        <div role="dialog" aria-label="Theme settings" className="theme-pop">
          <p className="theme-pop-title">Colour theme</p>
          <div role="radiogroup" aria-label="Colour theme" className="theme-swatches">
            {PALETTES.map((item) => {
              const active = item.id === palette;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setPalette(item.id)}
                  className={`theme-swatch ${active ? "is-active" : ""}`}
                >
                  <span className="theme-chip" style={{ background: `linear-gradient(135deg, ${item.swatch[0]} 55%, ${item.swatch[1]} 55%)` }}>
                    {active && <Check size={14} strokeWidth={3} />}
                  </span>
                  <span>{item.name}</span>
                </button>
              );
            })}
          </div>
          <p className="theme-pop-title">Appearance</p>
          <div role="radiogroup" aria-label="Appearance" className="theme-modes">
            {MODES.map((item) => {
              const Icon = MODE_ICONS[item.id];
              const active = item.id === mode;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setMode(item.id)}
                  className={`theme-mode ${active ? "is-active" : ""}`}
                >
                  <Icon size={15} /> {item.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
