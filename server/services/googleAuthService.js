/**
 * Google sign-in: verifies the ID token ("credential") that Google Identity
 * Services hands to the browser.
 *
 * Why the server verifies the token itself:
 *  - The browser is untrusted. Anything it sends (name, email, "I am verified")
 *    can be forged, so the only thing we trust is a token signed by Google.
 *  - verifyIdToken() downloads Google's public keys (cached by the library),
 *    checks the signature, the expiry and that the token was issued for OUR
 *    client id (the `audience`). A token minted for another app is rejected.
 *
 * Configuration: GOOGLE_CLIENT_ID is the OAuth "Web application" client id from
 * Google Cloud Console. Several ids can be listed, separated by commas (for
 * example one for production and one for a staging site).
 */
const { OAuth2Client } = require('google-auth-library');
const { httpError } = require('../utils/validation');

// One shared client: it keeps Google's signing keys cached between requests.
let client = null;
const getClient = () => {
  if (!client) client = new OAuth2Client();
  return client;
};

// Every client id this server accepts, taken from the environment.
const clientIds = () =>
  String(process.env.GOOGLE_CLIENT_ID || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

// True when Google sign-in has been set up for this deployment.
const isConfigured = () => clientIds().length > 0;

// The id the browser should use to render the Google button.
const publicClientId = () => clientIds()[0] || '';

/**
 * Verify a Google ID token and return the parts of the profile we use.
 * Throws an HTTP-friendly error (see utils/validation.httpError) when the token
 * is missing, invalid, expired or belongs to an unverified email address.
 */
const verifyGoogleIdToken = async (credential) => {
  if (!isConfigured()) {
    throw httpError(503, 'Google sign-in is not set up on this server yet.');
  }
  // A real ID token is a ~1 KB JWT. Reject anything wildly different early.
  if (typeof credential !== 'string' || credential.length < 20 || credential.length > 4096) {
    throw httpError(400, 'Google sign-in failed. Please try again.');
  }

  let payload;
  try {
    const ticket = await getClient().verifyIdToken({ idToken: credential, audience: clientIds() });
    payload = ticket.getPayload();
  } catch {
    // Do not leak library details to the browser; the reason is not useful to a shopper.
    throw httpError(401, 'We could not verify your Google sign-in. Please try again.');
  }

  if (!payload || !payload.sub || !payload.email) {
    throw httpError(401, 'Google did not share an email address for this account.');
  }
  // An unverified Google email must never be trusted: someone could create a
  // Google account with an address they do not own and take over a ShopNest account.
  if (payload.email_verified !== true) {
    throw httpError(401, 'Your Google email address is not verified.');
  }

  return {
    googleId: payload.sub, // Google's permanent, unique id for the person
    email: String(payload.email).toLowerCase(),
    name: payload.name || payload.given_name || String(payload.email).split('@')[0],
    avatar: typeof payload.picture === 'string' && payload.picture.startsWith('https://') ? payload.picture : '',
  };
};

module.exports = { verifyGoogleIdToken, isConfigured, publicClientId };
