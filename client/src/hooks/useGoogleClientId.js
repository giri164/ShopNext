import { useConfig } from "../api/config";

/**
 * The Google OAuth client id this site should use for "Continue with Google".
 *
 * Order of preference:
 *  1. VITE_GOOGLE_CLIENT_ID, baked in at build time (handy for local testing), then
 *  2. the id the API publishes at /api/config, so only the server needs configuring.
 * An empty string means Google sign-in is not set up and the button stays hidden.
 */
export default function useGoogleClientId() {
  const config = useConfig();
  return import.meta.env.VITE_GOOGLE_CLIENT_ID || config.googleClientId || "";
}
