import { useEffect, useLayoutEffect } from "react";

/**
 * Keeps the site header fixed at the top of the window and tells the rest of
 * the page how tall it is.
 *
 * Why not just `position: sticky`?
 *  - sticky silently stops working if ANY ancestor gets `overflow: hidden/auto`
 *    or `contain`, which is easy to introduce by accident;
 *  - the promo strip above the navigation would still scroll away.
 * A fixed header does not depend on its ancestors, and a spacer keeps the
 * page content from sliding underneath it.
 *
 * What this hook publishes (CSS custom properties on <html>):
 *   --header-full : full header height with the promo strip showing. The spacer uses it,
 *                   so content starts below the header.
 *   --promo-h     : height of the promo strip (banner + offers). On scroll the header
 *                   slides up by exactly this much, leaving only the navigation visible.
 *   --header-h    : height of what stays visible once scrolled. Sticky sidebars, anchors
 *                   and the admin menu use it as their `top` offset.
 *
 * The promo strip is hidden with a transform, not by changing its height, so the
 * layout never moves and there is no scroll jump.
 *
 * @param {React.RefObject} headerRef  the <header> element
 * @param {React.RefObject} promoRef   the collapsible part inside it
 * @param {Array} watch                values that can change the header height (for example `user`)
 */
export default function useFixedHeader(headerRef, promoRef, watch = []) {
  // Measure before the browser paints so the first frame is already correct.
  useLayoutEffect(() => {
    const header = headerRef.current;
    const root = document.documentElement;
    if (!header) {
      // No header on this page (login / create account): nothing to make room for, so
      // sticky sidebars and in-page anchors must not keep a stale offset from the last page.
      root.style.setProperty("--header-full", "0px");
      root.style.setProperty("--promo-h", "0px");
      root.style.setProperty("--header-h", "0px");
      return undefined;
    }

    const measure = () => {
      const total = header.offsetHeight;
      const promo = promoRef.current ? promoRef.current.offsetHeight : 0;
      root.style.setProperty("--header-full", `${total}px`);
      root.style.setProperty("--promo-h", `${promo}px`);
      root.style.setProperty("--header-h", `${Math.max(0, total - promo)}px`);
    };

    measure();
    // The header changes height when the window is resized, the search box wraps,
    // the admin bar appears or the offline notice shows. ResizeObserver covers all of it.
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(header);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
    // `watch` is intentionally spread: callers pass the values that affect height.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headerRef, promoRef, ...watch]);

  // Toggle the "scrolled" look. A data attribute is set directly on the element, so
  // scrolling never re-renders React; requestAnimationFrame limits it to once per frame.
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return undefined;
    let frame = 0;
    const update = () => {
      frame = 0;
      header.dataset.scrolled = window.scrollY > 8 ? "true" : "false";
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
    // Re-attach when the header is mounted again after a header-less page (same `watch` list).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headerRef, ...watch]);
}
