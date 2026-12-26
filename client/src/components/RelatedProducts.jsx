/**
 * 'You may also like' rail on the product page, fed from /api/products/:id/related.
 */
import { useEffect, useState } from "react";
import api from "../api/axios";
import ProductRail from "./home/ProductRail";

export default function RelatedProducts({ productId }) {
  const [products, setProducts] = useState([]);

  useEffect(() => {
    let active = true;
    if (!productId) return () => { active = false; };
    api.get(`/api/products/${productId}/related`)
      .then(({ data }) => active && setProducts(data.products || []))
      .catch(() => active && setProducts([]));
    return () => { active = false; };
  }, [productId]);

  if (!products.length) return null;
  return <ProductRail title="You may also like" products={products} />;
}
