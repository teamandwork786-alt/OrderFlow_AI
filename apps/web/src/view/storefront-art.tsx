/** Brand mark (inline SVG) and product pictures: uploaded photos first, bundled stock photos otherwise. */
import type { StorefrontProduct } from "@orderflow/shared";
import { imageUrl } from "../model/storefront-api.js";

export function BotanicalMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      >
        <path d="M16 29V15" />
        <path d="M16 22c-4 0-6-2-6-5 3 0 6 1.5 6 5Z" />
        <path d="M16 19c4 0 6-2 6-5-3 0-6 1.5-6 5Z" />
        <circle cx="16" cy="9" r="2.2" />
        <path d="M16 6.8c0-2.2-1.4-3.8-3.2-3.8 0 2.2 1.4 3.8 3.2 3.8Zm0 0c0-2.2 1.4-3.8 3.2-3.8 0 2.2-1.4 3.8-3.2 3.8Zm2.2 2.2c2.2 0 3.8-1.4 3.8-3.2-2.2 0-3.8 1.4-3.8 3.2Zm-4.4 0c-2.2 0-3.8-1.4-3.8-3.2 2.2 0 3.8 1.4 3.8 3.2Z" />
      </g>
    </svg>
  );
}

/**
 * Stock photographs bundled with the web app (Unsplash License, free to use),
 * shown until an Admin uploads the product's own photos (Slice 1D).
 */
const STOCK_BY_TITLE: Record<string, string> = {
  "Wavy Full-Length Golden Arch Mirror": "golden-arch-mirror",
  "Arched Brass Vanity Table Mirror": "brass-vanity-mirror",
  "Pleated Linen & Ceramic Table Lamp": "linen-table-lamp",
  "Sculptural Rattan & Brass Floor Lamp": "rattan-floor-lamp",
  "Crushed Glass & Gold Leaf Statement Vase": "statement-vase",
  "Amber Fluted Borosilicate Hurricane Vase": "hurricane-vase",
  "Fiddle Leaf Fig in Textured Terracotta Pot": "fiddle-leaf-fig",
  "Trailing Olive Branch Ceramic Planter": "olive-planter"
};

const STOCK_BY_CATEGORY: Record<string, string> = {
  Mirrors: "golden-arch-mirror",
  Lamps: "evening-lamp",
  "Vases & Glass": "statement-vase",
  "Artificial Plants": "fig-in-pot"
};

export const HERO_PHOTO = "/photos/hero.webp";

function stockPhoto(category: string, title?: string): string {
  const name =
    (title && STOCK_BY_TITLE[title]) ??
    STOCK_BY_CATEGORY[category] ??
    "fig-in-pot";
  return `/photos/${name}.webp`;
}

/** A real stock photograph for a product that has no uploaded photo yet. */
export function CategoryTile({
  category,
  title
}: {
  category: string;
  title?: string;
}) {
  return (
    <img
      className="tile-art tile-photo"
      src={stockPhoto(category, title)}
      alt={title ?? category}
      loading="lazy"
      decoding="async"
    />
  );
}

/** The product's first uploaded photo, or a stock photograph when it has none. */
export function ProductPicture({ product }: { product: StorefrontProduct }) {
  const first = product.images[0];
  if (!first)
    return <CategoryTile category={product.category} title={product.title} />;
  return (
    <img
      className="tile-art tile-photo"
      src={imageUrl(first.path)}
      alt={product.title}
      loading="lazy"
      decoding="async"
    />
  );
}
