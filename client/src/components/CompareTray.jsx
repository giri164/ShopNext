/**
 * Bar at the bottom of the screen listing the products picked for comparison.
 */
import ProductImage from "./ProductImage";
import { productPhoto } from "../utils/productPhotos";
import { Link, useLocation } from "react-router-dom";
import { GitCompareArrows, X } from "lucide-react";
import { COMPARE_LIMIT, useCompare } from "../context/CompareContext";

export default function CompareTray() {
  const { items, remove, clear } = useCompare();
  const { pathname } = useLocation();
  if (!items.length || pathname === "/compare" || pathname.startsWith("/admin") || pathname.startsWith("/pay/")) return null;

  return (
    <aside className="compare-tray" aria-label="Products to compare">
      <div className="compare-tray-items">
        {items.map((item) => (
          <span key={item._id} className="compare-chip">
            <span className="size-[34px] shrink-0 overflow-hidden rounded-[10px]"><ProductImage src={productPhoto(item)} alt={item.name} iconSize={18} /></span>
            <span className="compare-chip-name">{item.name}</span>
            <button type="button" aria-label={`Remove ${item.name} from comparison`} onClick={() => remove(item._id)}>
              <X size={14} />
            </button>
          </span>
        ))}
        {Array.from({ length: Math.max(0, 2 - items.length) }).map((_, index) => (
          <span key={`empty-${index}`} className="compare-chip compare-chip-empty">Add another</span>
        ))}
      </div>
      <div className="compare-tray-actions">
        <button type="button" onClick={clear} className="compare-clear">Clear</button>
        <Link to="/compare" className={`compare-go ${items.length < 2 ? "is-disabled" : ""}`} aria-disabled={items.length < 2} onClick={(event) => items.length < 2 && event.preventDefault()}>
          <GitCompareArrows size={17} /> Compare {items.length}/{COMPARE_LIMIT}
        </Link>
      </div>
    </aside>
  );
}
