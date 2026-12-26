/**
 * The one shared axios instance used for every API call.
 *   - `preview` is true in demo mode (vite --mode demo): requests are answered by
 *     the built-in adapter (api/demo.js) instead of the network.
 *   - Otherwise requests go to VITE_API_URL. A trailing /api is accepted and removed,
 *     because every call path already starts with /api.
 */
import axios from "axios";
export const preview = import.meta.env.MODE === "demo" || import.meta.env.VITE_DEMO_MODE === "true";
const url = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(
  /(\/api)?\/?$/,
  "",
);
const demo = (config) => import("./demo").then((module) => module.default(config));
const api = axios.create({
  baseURL: url,
  timeout: 10000,
  ...(preview ? { adapter: demo } : {}),
});
export default api;
