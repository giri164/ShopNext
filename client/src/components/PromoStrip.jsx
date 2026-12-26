/**
 * Rotating offers strip at the very top (free delivery, active coupons, COD, returns).
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useConfig } from "../api/config";
import { formatPrice } from "../utils/helpers";

export default function PromoStrip() {
  const config = useConfig();
  const [index, setIndex] = useState(0);
  const messages = [
    `Free delivery on orders above ${formatPrice(config.freeShippingMin)}`,
    ...config.offers.slice(0, 2).map((offer) => `Use ${offer.code}: ${offer.description}`),
    `Cash on Delivery up to ${formatPrice(config.codMax)}`,
    `${config.returnDays}-day easy returns`,
  ];
  useEffect(() => {
    const timer = setInterval(() => setIndex((value) => value + 1), 4200);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="promo-strip" role="region" aria-label="Offers">
      <p key={index % messages.length} className="promo-line">{messages[index % messages.length]}</p>
      <Link to="/contact" className="promo-help">Help</Link>
    </div>
  );
}
