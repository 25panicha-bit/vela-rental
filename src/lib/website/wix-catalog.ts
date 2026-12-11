import imported from './wix-products.json';
type Presentation = { name: string; images: string[] };
const products: Record<string, Presentation> = imported;
// Presentation only; pricing and availability remain in Supabase.
export function productPresentation(
 code: string,
 name: string,
 image: string | null,
 gallery: string[] = [],
 hidden: string[] = [],
) {
 const entry = products[code];
 const hiddenImages = new Set(hidden);
 const images = Array.from(
  new Set(
   [image, ...gallery, ...(entry?.images ?? [])]
    .filter((src): src is string => Boolean(src))
    .filter((src) => !hiddenImages.has(src)),
  ),
 );
 return { name: entry?.name ?? name.replace(/\s*\[[A-Z]{2}-[A-Z]{2,3}-\d+\]\s*/g, '').trim(), images };
}
export const wixOrder = Object.keys(products);
export const inspirationImages = Array.from({length:8},(_,i)=>`/wix/inspo-${i+1}.jpeg`);
