/**
 * Full-screen image viewer for the product gallery (arrow keys to browse, Escape to close).
 */
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import ProductImage from "./ProductImage";

export default function Lightbox({ src, alt, views, index, onIndex, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") onIndex((index + 1) % views.length);
      if (event.key === "ArrowLeft") onIndex((index - 1 + views.length) % views.length);
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [index, views.length, onClose, onIndex]);

  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`${alt}, enlarged`} ref={ref} tabIndex={-1} onClick={onClose}>
      <button type="button" className="lightbox-close" aria-label="Close" onClick={onClose}><X size={22} /></button>
      <button type="button" className="lightbox-nav left" aria-label="Previous view" onClick={(event) => { event.stopPropagation(); onIndex((index - 1 + views.length) % views.length); }}><ChevronLeft size={26} /></button>
      <div className={`lightbox-stage ${views[index].cls}`} onClick={(event) => event.stopPropagation()}>
        <ProductImage src={src} alt={alt} iconSize={120} />
      </div>
      <button type="button" className="lightbox-nav right" aria-label="Next view" onClick={(event) => { event.stopPropagation(); onIndex((index + 1) % views.length); }}><ChevronRight size={26} /></button>
      <p className="lightbox-caption">{views[index].label} · {index + 1} of {views.length}</p>
    </div>,
    document.body,
  );
}
