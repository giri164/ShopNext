/**
 * Colour theme and light/dark appearance.
 *   palette : one of PALETTES (seafoam, lavender, peach, ocean, meadow)
 *   mode    : light, dark or auto (follows the device)
 * The choice is saved in localStorage and applied as data-palette / data-mode on <html>;
 * index.html applies it before the first paint so there is no flash of the wrong colours.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export const PALETTES = [
  { id: "seafoam", name: "Seafoam", swatch: ["#0b8683", "#e46e61"] },
  { id: "lavender", name: "Lavender", swatch: ["#6e63c8", "#b6457e"] },
  { id: "peach", name: "Peach", swatch: ["#e46a7e", "#d97a3a"] },
  { id: "ocean", name: "Ocean", swatch: ["#2f7fc1", "#e0873c"] },
  { id: "meadow", name: "Meadow", swatch: ["#4b8f4f", "#c0624a"] },
];

export const MODES = [
  { id: "light", name: "Light" },
  { id: "dark", name: "Dark" },
  { id: "auto", name: "Auto" },
];

const PALETTE_KEY = "shopnest_palette";
const MODE_KEY = "shopnest_mode";
const ThemeContext = createContext(null);

function read(key, allowed, fallback) {
  try {
    const value = localStorage.getItem(key);
    return allowed.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function systemPrefersDark() {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

export function ThemeProvider({ children }) {
  const [palette, setPaletteState] = useState(() => read(PALETTE_KEY, PALETTES.map((p) => p.id), "seafoam"));
  const [mode, setModeState] = useState(() => read(MODE_KEY, MODES.map((m) => m.id), "light"));
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  useEffect(() => {
    if (typeof matchMedia !== "function") return undefined;
    const query = matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event) => setSystemDark(event.matches);
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    }
    query.addListener(onChange);
    return () => query.removeListener(onChange);
  }, []);

  const resolvedMode = mode === "auto" ? (systemDark ? "dark" : "light") : mode;

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-palette", palette);
    root.setAttribute("data-mode", resolvedMode);
    root.style.colorScheme = resolvedMode;
    const bg = getComputedStyle(root).getPropertyValue("--bg").trim().split(/\s+/);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && bg.length === 3) meta.setAttribute("content", `rgb(${bg.join(",")})`);
  }, [palette, resolvedMode]);

  const setPalette = useCallback((id) => {
    if (!PALETTES.some((item) => item.id === id)) return;
    document.documentElement.setAttribute("data-palette", id);
    setPaletteState(id);
    try { localStorage.setItem(PALETTE_KEY, id); } catch { return; }
  }, []);

  const setMode = useCallback((id) => {
    if (!MODES.some((item) => item.id === id)) return;
    const root = document.documentElement;
    root.classList.add("theme-fade");
    root.setAttribute("data-mode", id === "auto"
      ? (systemPrefersDark() ? "dark" : "light")
      : id);
    setTimeout(() => root.classList.remove("theme-fade"), 450);
    setModeState(id);
    try { localStorage.setItem(MODE_KEY, id); } catch { return; }
  }, []);

  const toggleMode = useCallback(() => setMode(resolvedMode === "dark" ? "light" : "dark"), [resolvedMode, setMode]);

  const value = useMemo(
    () => ({ palette, mode, resolvedMode, setPalette, setMode, toggleMode }),
    [palette, mode, resolvedMode, setPalette, setMode, toggleMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}
