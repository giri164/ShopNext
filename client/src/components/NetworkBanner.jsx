import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/**
 * A thin notice under the header while the browser reports that it is offline,
 * so a failed button press is understood as "no connection" rather than "the
 * shop is broken". It disappears by itself when the connection returns.
 */
export default function NetworkBanner() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  if (online) return null;
  return (
    <div role="status" className="network-banner">
      <WifiOff size={15} aria-hidden="true" /> You are offline. Browsing may be limited until your connection returns.
    </div>
  );
}
