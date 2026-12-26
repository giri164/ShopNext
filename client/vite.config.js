/**
 * Vite build configuration.
 *
 * `base` is the public path the site is served from:
 *  - "/"            for Vercel, Render static sites and local development (default);
 *  - "/mern-shop/"  for a GitHub Pages project site. The Pages workflow sets
 *                   VITE_BASE so scripts, styles and product images resolve correctly.
 * Product images are built with import.meta.env.BASE_URL, so they follow `base`.
 */
/* global process -- vite.config.js runs in Node, where `process` exists */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  base: process.env.VITE_BASE || "/",
  plugins: [react(), tailwind()],
});
