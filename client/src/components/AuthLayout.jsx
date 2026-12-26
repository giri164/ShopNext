/**
 * Centered card used by the login, sign-up and password-reset pages.
 *
 * Login and create-account have no site header (see utils/headerless.js), so on those
 * two pages the application name is shown large and centred above the card — and
 * nothing else. The password-reset page still sits under the normal header, so it keeps
 * the small name inside the card as before.
 */
import { Link, useLocation } from "react-router-dom";
import { isHeaderless } from "../utils/headerless";

// "ShopNest" with the second half in the brand gradient, linking back to the shop.
function AppName({ className }) {
  return (
    <Link to="/" aria-label="ShopNest home" className={className}>
      Shop<span className="text-gradient">Nest</span>
    </Link>
  );
}

export default function AuthLayout({ title, description, children }) {
  const { pathname } = useLocation();
  const headerless = isHeaderless(pathname);

  return (
    <main className={`mx-auto max-w-md p-5 ${headerless ? "auth-page-headerless" : "my-6"}`}>
      {/* Header-less pages: the app name stands alone above the card. */}
      {headerless && (
        <div className="auth-brand">
          <AppName className="auth-brand-name" />
        </div>
      )}
      <section className="bg-white shadow-card rounded-xl p-7">
        {/* Pages that keep the header also keep the small name inside the card. */}
        {!headerless && <AppName className="text-secondary text-xl font-black" />}
        <h1 className={`${headerless ? "" : "mt-5 "}text-3xl font-black text-secondary`}>{title}</h1>
        <p className="my-4 text-sm leading-relaxed text-slate-500">{description}</p>
        {children}
      </section>
      <Link className="block text-center mt-5" to="/">
        &larr; Back to home
      </Link>
    </main>
  );
}
