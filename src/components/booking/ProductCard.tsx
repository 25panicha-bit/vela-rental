import Image from "next/image";
import Link from "next/link";

import { rentCardImage } from "@/lib/website/rent-card-images";
import { productPresentation } from "@/lib/website/wix-catalog";

type Props = {
  href: string;
  code: string;
  name: string;
  brand?: string;
  size: string;
  imageUrl: string | null;
  price: number;
  days?: number;
  tilt?: number;
  images?: { image_url: string; sort_order: number }[];
};

export default function ProductCard({ href, code, name, size, imageUrl, price, days, images = [] }: Props) {
  const gallery = images
    .filter((image) => image.sort_order >= 0)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((image) => image.image_url);
  const hidden = images.filter((image) => image.sort_order < 0).map((image) => image.image_url);
  const presentation = productPresentation(code, name, imageUrl, gallery, hidden);
  const cardArtwork = rentCardImage(code);
  const displayImage = cardArtwork ?? presentation.images[0];

  return (
    <Link href={href} className="wix-product-card">
      <div className={`wix-card-image${cardArtwork ? " wix-rent-card-image" : ""}`}>
        {displayImage ? (
          <Image
            src={displayImage}
            alt={presentation.name}
            fill
            sizes="(min-width:1000px) 28vw, 46vw"
            className={cardArtwork ? "wix-rent-card-artwork" : undefined}
          />
        ) : (
          <div className="h-full flex items-center justify-center text-sm">ยังไม่มีรูป</div>
        )}
      </div>
      <h3 className="line-clamp-2">{presentation.name}</h3>
      <p className="wix-card-price">
        {days ? (
          <>฿{price.toLocaleString("th-TH")} <span>· {days} วัน</span></>
        ) : (
          <><span>เริ่ม</span> ฿{price.toLocaleString("th-TH")}</>
        )}
      </p>
      <p className="wix-card-size">ไซซ์ {size || "—"}</p>
      <span className="wix-card-action">{days ? "ดูชุด & จอง" : "ดูชุด"}</span>
    </Link>
  );
}
