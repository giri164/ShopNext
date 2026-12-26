/**
 * Share button: opens the phone's share sheet, or copies the link on a computer.
 */
import { Share2 } from "lucide-react";
import { useToast } from "../context/ToastContext";

export default function ShareButton({ title, text, className = "" }) {
  const { notify } = useToast();

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      notify("Link copied to your clipboard");
    } catch (err) {
      if (err?.name !== "AbortError") notify("Couldn't share this link. Copy it from the address bar.", "info");
    }
  }

  return (
    <button type="button" onClick={share} aria-label="Share this product" className={`share-btn ${className}`}>
      <Share2 size={19} />
    </button>
  );
}
