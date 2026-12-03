import { useEffect, useState } from "react";
import { getProductDisplayImage, getProductMediaBySku, loadProductMediaIndex } from "../../data/productMedia";
import type { ProductMediaAsset } from "../../types/productPositioning";

export function ProductFinderPhoto({ sku }: { sku: string }) {
  const [photo, setPhoto] = useState<ProductMediaAsset>();

  useEffect(() => {
    let active = true;
    void loadProductMediaIndex().then((index) => {
      const media = getProductMediaBySku(index, sku);
      if (active) {
        const exact = media?.sku.trim().toUpperCase() === sku.trim().toUpperCase() ? media : undefined;
        setPhoto(getProductDisplayImage(sku, exact, exact?.front ?? exact?.gallery[0] ?? exact?.rear));
      }
    });
    return () => { active = false; };
  }, [sku]);

  if (!photo) return null;
  return (
    <img
      src={photo.url}
      alt={photo.alt || sku}
      className="wm-product-finder-photo"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setPhoto(undefined)}
    />
  );
}
