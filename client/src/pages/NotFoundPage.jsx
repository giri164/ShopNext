/**
 * Page shown for an address that does not exist.
 */
import { Link, useLocation } from "react-router-dom";
import { Compass } from "lucide-react";
import StateMessage from "../components/StateMessage";

export default function NotFound() {
  const { pathname } = useLocation();
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <StateMessage
        icon={Compass}
        title="This page took a wrong turn"
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/" className="btn-3d rounded-xl px-5 py-2.5 text-sm font-bold text-white">Back to home</Link>
            <Link to="/track-order" className="rounded-xl border border-violet-200 bg-white px-5 py-2.5 text-sm font-bold text-primary hover:bg-violet-50">Track an order</Link>
          </div>
        }
      >
        We could not find <code className="rounded bg-violet-50 px-1.5 py-0.5 text-primary">{pathname}</code>. The link may be old or mistyped.
      </StateMessage>
    </div>
  );
}
