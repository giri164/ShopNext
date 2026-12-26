/**
 * Remembers a referral code between the moment a friend opens a shared link
 * (for example https://shop.example/register?ref=K7M2QX9D) and the moment they
 * finish signing up, which can take several screens (email code, Google popup).
 *
 * sessionStorage is used on purpose: the code lives only for this browser tab
 * and disappears when it is closed, so an old code never follows someone around.
 */
const KEY = "shopnest_ref";

// Keep only letters and digits, upper-case, at most 12 characters (matches the server).
const clean = (value) => String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12);

/** Read ?ref=CODE from a URL query string and remember it. */
export function rememberReferral(search) {
  const code = clean(new URLSearchParams(search).get("ref"));
  if (!code) return;
  try {
    sessionStorage.setItem(KEY, code);
  } catch {
    // Storage can be blocked (private mode). The code simply will not be remembered.
  }
}

/** The remembered code, or an empty string. */
export function getReferral() {
  try {
    return sessionStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
}

/** Forget the code once it has been used. */
export function clearReferral() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

export { clean as cleanReferral };
