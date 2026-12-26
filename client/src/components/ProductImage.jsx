/**
 * Product picture with a category icon as the fallback when the image is missing or fails to load.
 */
import { useState } from "react";
import { bundledProductPhoto } from "../utils/productPhotos";
import {
  Smartphone,
  Laptop,
  Camera,
  Shirt,
  Footprints,
  Watch,
  BookOpen,
  Package,
} from "lucide-react";
export default function ProductImage({ src, alt, iconSize = 50 }) {
  const [failure, setFailure] = useState({ source: "", urls: [] });
  const fallback = bundledProductPhoto(alt);
  const failed = failure.source === src ? failure.urls : [];
  const current = [src, fallback].find((url) => url && !failed.includes(url));
  const Icon =
    [
      [/phone|pixelon/i, Smartphone],
      [/laptop/i, Laptop],
      [/cam/i, Camera],
      [/shirt|jacket/i, Shirt],
      [/watch/i, Watch],
      [/shoe|sneaker/i, Footprints],
      [/code|design/i, BookOpen],
    ].find(([re]) => re.test(alt))?.[1] || Package;
  return current ? (
    <img
      loading="lazy"
      className="w-full h-full object-contain"
      src={current}
      alt={alt}
      onError={() => setFailure({ source: src, urls: [...failed, current] })}
    />
  ) : (
    <div className="grid place-items-center h-full w-full bg-linear-to-br from-indigo-50 to-sky-100 text-primary">
      <Icon size={iconSize} strokeWidth={1.3} />
    </div>
  );
}
