import { useEffect, useRef, useState } from "react";
import { preview } from "../api/axios";
import useGoogleClientId from "../hooks/useGoogleClientId";
import { useTheme } from "../context/ThemeContext";

/**
 * "Continue with Google" button.
 *
 * How the sign-in works
 *  1. We load Google's small script (Google Identity Services) once.
 *  2. Google draws its official button inside our container.
 *  3. When the person picks an account, Google calls us back with a signed
 *     "credential" (an ID token). We pass it to the parent through `onCredential`,
 *     which sends it to our API. The API verifies the signature; the browser
 *     never decides on its own who the user is.
 *
 * Where the client id comes from
 *  - VITE_GOOGLE_CLIENT_ID at build time (optional override), otherwise
 *  - /api/config at run time, so only the server needs GOOGLE_CLIENT_ID.
 *
 * Demo mode (no backend) shows a clearly labelled fake button, so the whole
 * flow can be presented without a Google account or internet access.
 * When no client id is configured the component renders nothing.
 */

const SCRIPT_SRC = "https://accounts.google.com/gsi/client";
let scriptPromise = null;

// Load Google's script a single time, however many buttons are on screen.
function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve(window.google);
      script.onerror = () => {
        scriptPromise = null; // allow a retry later (for example after the network returns)
        reject(new Error("Could not load Google sign-in"));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.1 5.3-4.6 7l7.1 5.5c4.2-3.9 7.2-9.6 7.2-17z" />
    <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.1-5.5c-2 1.4-4.6 2.2-8.8 2.2-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

/**
 * @param {string}   text         Google's label: "continue_with" | "signin_with" | "signup_with"
 * @param {function} onCredential Called with the Google ID token when the person picks an account
 * @param {function} onError      Called with a short message if the Google script cannot load
 */
export default function GoogleButton({ text = "continue_with", onCredential, onError }) {
  const clientId = useGoogleClientId();
  const { resolvedMode } = useTheme();
  const holder = useRef(null);
  const [failed, setFailed] = useState(false);

  // Keep the latest callbacks without re-rendering Google's button every time they change.
  const callbacks = useRef({ onCredential, onError });
  useEffect(() => {
    callbacks.current = { onCredential, onError };
  });

  useEffect(() => {
    if (preview || !clientId || !holder.current) return undefined;
    let cancelled = false;
    loadGoogleScript()
      .then((google) => {
        if (cancelled || !holder.current) return;
        google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => response.credential && callbacks.current.onCredential?.(response.credential),
          ux_mode: "popup",
          auto_select: false,
        });
        holder.current.innerHTML = ""; // redraw cleanly when the theme changes
        google.accounts.id.renderButton(holder.current, {
          type: "standard",
          theme: resolvedMode === "dark" ? "filled_black" : "outline",
          size: "large",
          shape: "pill",
          text,
          logo_alignment: "left",
          // Google allows 200 to 400 px; fit the container within that range.
          width: Math.max(200, Math.min(400, holder.current.clientWidth || 320)),
        });
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
        callbacks.current.onError?.("Google sign-in could not load. Check your connection or use your email instead.");
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, resolvedMode, text]);

  // Demo mode: a labelled stand-in that "signs in" a fictional Google account.
  if (preview) {
    return (
      <button type="button" onClick={() => onCredential?.("demo-google-credential")} className="google-btn google-btn-demo">
        <GoogleMark />
        <span>Continue with Google</span>
        <em>demo</em>
      </button>
    );
  }

  if (!clientId || failed) return null;
  return <div ref={holder} className="google-holder" aria-label="Continue with Google" />;
}

/**
 * The button plus an "or" divider, shown only when Google sign-in is available
 * (a configured client id, or demo mode). Drop it under a form: it hides itself otherwise.
 */
export function GoogleSection({ onCredential, onError, text }) {
  const clientId = useGoogleClientId();
  if (!preview && !clientId) return null;
  return (
    <div className="google-section">
      <div className="auth-divider" role="separator"><span>or</span></div>
      <GoogleButton text={text} onCredential={onCredential} onError={onError} />
    </div>
  );
}
