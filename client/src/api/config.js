/**
 * Public shop settings (delivery fees, coin rules, return window, active offers,
 * Google client id ...) fetched once from /api/config and cached. If the request
 * fails the built-in DEFAULTS are used, so pages still render.
 */
import { useEffect, useState } from "react";
import api from "./axios";
import { DEFAULTS } from "../utils/delivery";

let cached = null;
let pending = null;

// Fetch the settings once; concurrent callers share the same request.
export function loadConfig() {
  if (cached) return Promise.resolve(cached);
  pending ||= api
    .get("/api/config")
    .then(({ data }) => {
      cached = { ...DEFAULTS, ...data };
      return cached;
    })
    .catch(() => DEFAULTS)
    .finally(() => {
      pending = null;
    });
  return pending;
}

// React hook: returns the cached settings immediately and refreshes them when loaded.
export function useConfig() {
  const [config, setConfig] = useState(cached || DEFAULTS);
  useEffect(() => {
    let active = true;
    loadConfig().then((next) => {
      if (active) setConfig(next);
    });
    return () => {
      active = false;
    };
  }, []);
  return config;
}
