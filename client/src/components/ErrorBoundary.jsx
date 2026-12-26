import { Component } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";

/**
 * Error boundary: catches a crash while rendering a page and shows a friendly
 * message instead of a blank white screen.
 *
 * Why it exists: a single bad prop on the product page once threw during
 * render and React unmounted the entire application, header included. With the
 * boundary around the routes, the header, bag and navigation keep working and
 * the shopper can go elsewhere.
 *
 * Usage: <ErrorBoundary key={location.pathname}> ... routes ... </ErrorBoundary>
 * Changing the `key` on navigation resets the boundary, so leaving a broken
 * page clears the error automatically.
 *
 * Reporting: the error is logged to the console with a short reference. A real
 * deployment can forward it to a monitoring service by defining
 * `window.__shopnestReportError = (error, info, ref) => {...}`.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, reference: "" };
  }

  // React calls this while rendering to learn that a child crashed.
  static getDerivedStateFromError(error) {
    return { error, reference: Math.random().toString(36).slice(2, 8).toUpperCase() };
  }

  // React calls this after the crash with the component stack.
  componentDidCatch(error, info) {
    console.error(`[ErrorBoundary ${this.state.reference}]`, error, info?.componentStack);
    try {
      window.__shopnestReportError?.(error, info, this.state.reference);
    } catch {
      // A broken reporter must never cause a second crash.
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto my-16 max-w-lg rounded-3xl border border-line bg-white p-8 text-center shadow-card">
        <h1 className="text-2xl font-black text-secondary">Something went wrong on this page</h1>
        <p className="mt-3 text-sm text-muted">
          The rest of the shop is still working. Try again, or go back to the home page.
          If it keeps happening, tell us the reference below.
        </p>
        <p className="mt-3 font-mono text-xs text-muted">Reference {this.state.reference}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" className="btn-3d px-5 py-2.5 text-sm" onClick={() => window.location.reload()}>
            <RefreshCw size={16} /> Reload page
          </button>
          <Link to="/" className="btn-3d btn-3d-glass px-5 py-2.5 text-sm" onClick={() => this.setState({ error: null })}>
            Back to home
          </Link>
        </div>
      </div>
    );
  }
}
