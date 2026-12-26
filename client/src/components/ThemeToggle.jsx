/**
 * One-click light / dark switch in the header.
 */
import { Moon, Sun } from "lucide-react";
import { useTheme } from "../context/ThemeContext";

export default function ThemeToggle({ className = "" }) {
  const { resolvedMode, toggleMode } = useTheme();
  const dark = resolvedMode === "dark";
  return (
    <button
      type="button"
      onClick={toggleMode}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark}
      title={dark ? "Light mode" : "Dark mode"}
      className={`nav-icon-btn mode-toggle inline-flex ${className}`}
    >
      <span className="mode-toggle-icon" data-dark={dark}>
        {dark ? <Sun size={21} /> : <Moon size={21} />}
      </span>
    </button>
  );
}
