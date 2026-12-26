/**
 * Pages that are shown WITHOUT the site header.
 *
 * The login and create-account pages are a focused task: no search box, no
 * menus, no offers strip, no bottom tab bar. Only the application name is shown
 * (see components/AuthLayout.jsx). App.jsx and AuthLayout.jsx both ask this one
 * helper, so the list lives in a single place.
 *
 * Matches "/login" and "/register" with or without a trailing slash. Other
 * sign-in related pages (for example "/forgot-password") keep the normal header.
 *
 * @param {string} pathname  the router's current pathname
 * @returns {boolean}
 */
export function isHeaderless(pathname) {
  return /^\/(login|register)\/?$/i.test(pathname || "");
}
