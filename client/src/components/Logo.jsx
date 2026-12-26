/**
 * The ShopNest logo mark and wordmark as inline SVG, so they follow the colour theme.
 */
import { useId } from "react";
import { Link } from "react-router-dom";

export function LogoMark({ size = 40, className = "" }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}b`} x1="8" y1="16" x2="40" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: "rgb(var(--b-400))" }} />
          <stop offset="1" style={{ stopColor: "rgb(var(--b-700))" }} />
        </linearGradient>
        <linearGradient id={`${id}e`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "rgb(var(--a-400))" }} />
          <stop offset="1" style={{ stopColor: "rgb(var(--a-600))" }} />
        </linearGradient>
        <linearGradient id={`${id}h`} x1="16" y1="4" x2="34" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: "rgb(var(--a-300))" }} />
          <stop offset="1" style={{ stopColor: "rgb(var(--a-500))" }} />
        </linearGradient>
      </defs>
      <path d="M16.5 20v-5.5a7.5 7.5 0 0 1 15 0V20" fill="none" stroke={`url(#${id}h)`} strokeWidth="3.6" strokeLinecap="round" />
      <path d="M9.6 17.5h28.8a2.6 2.6 0 0 1 2.6 2.8l-1.9 20.6a4.8 4.8 0 0 1-4.8 4.1H13.7a4.8 4.8 0 0 1-4.8-4.1L7 20.3a2.6 2.6 0 0 1 2.6-2.8z" fill={`url(#${id}b)`} />
      <ellipse cx="24" cy="27.2" rx="4.4" ry="5.4" fill={`url(#${id}e)`} />
      <path d="M12.5 28.6h23a11.5 11.5 0 0 1-23 0z" fill="#fff" opacity="0.96" />
      <path d="M17.5 33.4c3.9 3 9.1 3 13 0" fill="none" stroke="rgb(var(--b-300))" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
    </svg>
  );
}

export default function Logo({ to = "/", size = 40, className = "" }) {
  return (
    <Link to={to} aria-label="ShopNest home" className={`brand-lockup ${className}`}>
      <LogoMark size={size} />
      <span className="brand-word">
        Shop<span className="text-gradient">Nest</span>
      </span>
    </Link>
  );
}
