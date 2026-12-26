import { useEffect, useState } from "react";
import { Check, Copy, Gift, Share2 } from "lucide-react";
import api, { preview } from "../api/axios";
import { useToast } from "../context/ToastContext";

/**
 * "Invite friends" card on the Account > Nest Coins tab.
 *
 * Shows the signed-in user's personal invite code and a ready-to-share link.
 * When a friend signs up with it and their first order is delivered, both
 * people receive the referral bonus in Nest Coins (rules in
 * server/services/referralService.js; the amount comes from the API).
 *
 * The link opens the sign-up page with ?ref=CODE, which utils/referral.js
 * remembers until the friend finishes registering.
 */
export default function InviteCard() {
  const { notify } = useToast();
  const [info, setInfo] = useState(null); // { code, bonus, invited, rewarded, earned }
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let active = true;
    api
      .get("/api/account/referral")
      .then(({ data }) => active && setInfo(data))
      .catch(() => active && setInfo(false)); // false = could not load; the card hides itself
    return () => {
      active = false;
    };
  }, []);

  if (info === false) return null;

  // Demo mode uses hash routing (#/register), the real site uses normal paths.
  const link = info
    ? `${window.location.origin}${preview ? `${window.location.pathname}#` : ""}/register?ref=${info.code}`
    : "";

  async function copy(text, what) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 1800);
    } catch {
      notify("Couldn't copy. Select the text and copy it by hand.", "error");
    }
  }

  async function share() {
    // Phones open their share sheet; computers fall back to copying the link.
    if (navigator.share) {
      try {
        await navigator.share({ title: "Join me on ShopNest", text: `Use my code ${info.code} and we both get ${info.bonus} Nest Coins.`, url: link });
        return;
      } catch {
        return; // the person closed the share sheet
      }
    }
    copy(link, "link");
  }

  return (
    <section className="invite-card rounded-3xl border border-line bg-white p-6 shadow-card" aria-label="Invite friends">
      <div className="flex items-start gap-3">
        <span className="invite-icon" aria-hidden="true"><Gift size={20} /></span>
        <div>
          <h2 className="text-lg font-black text-secondary">Invite friends, earn Nest Coins</h2>
          <p className="mt-1 text-sm text-muted">
            When a friend joins with your code and their first order is delivered, you both get {info ? info.bonus : "…"} Nest Coins.
          </p>
        </div>
      </div>

      <div className="invite-code-row">
        <code className="invite-code" aria-label="Your invite code">{info ? info.code : "········"}</code>
        <button type="button" className="invite-btn" disabled={!info} onClick={() => copy(info.code, "code")}>
          {copied === "code" ? <Check size={15} /> : <Copy size={15} />} {copied === "code" ? "Copied" : "Copy code"}
        </button>
        <button type="button" className="invite-btn invite-btn-primary" disabled={!info} onClick={share}>
          {copied === "link" ? <Check size={15} /> : <Share2 size={15} />} {copied === "link" ? "Link copied" : "Share link"}
        </button>
      </div>

      {info && (
        <dl className="invite-stats">
          <div><dt>Friends joined</dt><dd>{info.invited}</dd></div>
          <div><dt>Rewarded</dt><dd>{info.rewarded}</dd></div>
          <div><dt>Coins earned</dt><dd>{info.earned}</dd></div>
        </dl>
      )}
    </section>
  );
}
