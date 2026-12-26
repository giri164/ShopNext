/**
 * Shipping, returns, privacy and terms pages, chosen by the URL slug.
 */
import { Link, useParams } from "react-router-dom";
import { useConfig } from "../api/config";
import { formatPrice } from "../utils/helpers";
import NotFound from "./NotFoundPage";

function pages(config) {
  const free = formatPrice(config.freeShippingMin);
  return {
    shipping: {
      title: "Shipping & delivery",
      updated: "Delivery times are counted in working days (Monday to Saturday).",
      sections: [
        ["Delivery options", [
          `Standard delivery: ${formatPrice(config.shippingFee)}, or free on orders of ${free} or more.`,
          "Standard takes about 2–4 working days to major metro cities, 3–6 days to other serviceable PIN codes and 8–12 days to remote areas.",
          `Express delivery: ${formatPrice(config.expressFee)} flat. About 1–2 working days to metro cities and 2–3 days elsewhere. It is not available for remote PIN codes.`,
        ]],
        ["Delivery estimate", [
          "Enter your PIN code on a product page or at checkout to see the exact delivery window for your address.",
          "The estimate starts after your payment is confirmed (or your Cash on Delivery order is placed).",
        ]],
        ["Tracking", [
          "Every order has a number that starts with SN. Use Track order with that number and your email or phone to follow it, or open My orders when signed in.",
          "Status moves through Placed, Confirmed, Packed, Shipped, Out for delivery and Delivered.",
        ]],
        ["Missed delivery", ["If nobody is available, the courier will try again. Contact us if you need to change the delivery address before the order ships."]],
      ],
    },
    returns: {
      title: "Returns & refunds",
      updated: `Returns are accepted within ${config.returnDays} days of delivery.`,
      sections: [
        ["What you can return", [
          `Items that are unused, unopened where applicable, and in original packaging can be returned within ${config.returnDays} days of delivery.`,
          "For hygiene reasons, opened makeup, skincare, fragrance and personal-care items cannot be returned unless they arrived damaged or wrong.",
        ]],
        ["How to request a return", [
          `Open the delivered order in My orders and choose Request a return within ${config.returnDays} days. Pick a reason, add a note, and we will review it within one working day.`,
          "Once approved, we arrange a pickup. When the items reach us your refund is issued, and any Nest Coins you used on the order are returned.",
        ]],
        ["Damaged or wrong item", ["Tell us within 48 hours of delivery with your order number and a photo and we will arrange a replacement or refund."]],
        ["Cancelling an order", [
          "You can cancel from My orders until the order is packed. Stock is released immediately, and any Nest Coins you used come back to your account.",
          "Online payments are refunded to the original payment method. Banks usually take 5–7 working days to show the refund.",
        ]],
        ["Refund timing", ["Refunds are started once the returned item passes a quick quality check, or immediately for cancelled prepaid orders. Cash on Delivery refunds are sent by bank transfer."]],
      ],
    },
    cod: {
      title: "Cash on Delivery",
      updated: "Pay when your order arrives.",
      sections: [
        ["When COD is available", [
          `Orders up to ${formatPrice(config.codMax)} can be paid on delivery.`,
          "A few remote PIN codes are prepaid only. Checkout tells you before you place the order.",
        ]],
        ["COD handling fee", [`A flat ${formatPrice(config.codFee)} handling fee is added to Cash on Delivery orders. It is shown in your order summary before you confirm.`]],
        ["At the doorstep", ["Please keep the exact amount ready. We accept cash and UPI at the time of delivery where the courier supports it."]],
        ["Prefer to pay online?", ["Online payments by UPI, card or net banking are free of extra charges and can make delivery faster."]],
      ],
    },
    privacy: {
      title: "Privacy policy",
      updated: "How we handle your information.",
      sections: [
        ["What we collect", [
          "Account details (name, email, phone), delivery addresses, your orders and payment status, reviews, wishlist and recently viewed items.",
          "If you subscribe to our newsletter or write to us, we keep your email and message so we can reply.",
        ]],
        ["How we use it", [
          "To process and deliver orders, send order updates, prevent fraud and improve the store.",
          "We do not sell your personal data. We share only what is needed with payment and delivery partners.",
        ]],
        ["Payments", ["Card and UPI details are handled by our payment partner. ShopNest never stores your card number, CVV or UPI PIN."]],
        ["Your choices", ["You can update your details from My account, unsubscribe from emails at any time, and contact us to ask for your data to be deleted."]],
      ],
    },
    terms: {
      title: "Terms of use",
      updated: "The rules for using ShopNest.",
      sections: [
        ["Using the store", [
          "You must provide accurate details when you register and order, and keep your sign-in details to yourself.",
          "We may cancel orders that look fraudulent or that were placed with incorrect prices or stock information, and will refund any payment.",
        ]],
        ["Prices and offers", [
          "Prices are in Indian Rupees and include applicable taxes. Coupons have their own limits and cannot be combined unless stated.",
          "We can end an offer at any time. Offers never apply to orders that are already placed.",
        ]],
        ["Orders", ["An order is confirmed once payment succeeds, or once a Cash on Delivery order is placed. Unpaid orders are released automatically after 15 minutes."]],
        ["Liability", ["We take care to keep information accurate but cannot promise the store is always error-free or available."]],
      ],
    },
  };
}

export default function PolicyPage() {
  const { slug } = useParams();
  const config = useConfig();
  const all = pages(config);
  const page = all[slug];
  if (!page) return <NotFound />;
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-primary">Policies</p>
      <h1 className="mt-1 text-3xl font-black tracking-tight text-secondary sm:text-4xl">{page.title}</h1>
      <p className="mt-2 text-muted">{page.updated}</p>
      <nav aria-label="Policies" className="mt-6 flex flex-wrap gap-2">
        {Object.entries(all).map(([key, value]) => (
          <Link key={key} to={`/policy/${key}`} aria-current={key === slug ? "page" : undefined} className={`rounded-full border px-4 py-1.5 text-sm font-bold ${key === slug ? "border-primary bg-primary text-white" : "border-violet-200 bg-white text-primary hover:bg-violet-50"}`}>{value.title}</Link>
        ))}
      </nav>
      <div className="mt-8 grid gap-5">
        {page.sections.map(([heading, lines]) => (
          <section key={heading} className="detail-card rounded-3xl p-6">
            <h2 className="text-lg font-black text-secondary">{heading}</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-secondary marker:text-primary">
              {lines.map((line) => <li key={line}>{line}</li>)}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-8 text-sm text-muted">Still need help? <Link to="/contact" className="font-bold text-primary hover:underline">Contact us</Link>.</p>
    </div>
  );
}
