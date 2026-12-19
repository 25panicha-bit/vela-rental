import { Suspense } from "react";
import Link from "next/link";
import ProductImage from "@/components/admin/ProductImage";
import { PageHeader } from "@/components/admin/ui";
import { getStaffSession } from "@/lib/auth/staff";
import { listCategoryCodes, listInventory } from "@/lib/inventory/queries";
import { PRODUCT_STATUSES, statusLabel, type ProductStatus } from "@/lib/inventory/product-form";

const baht = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });

export default function InventoryPage({ searchParams }: PageProps<"/admin/inventory">) {
  return (
    <>
      <PageHeader title="ชุดทั้งหมด" subtitle="สถานะ ราคาเช่า และรูปของแต่ละชุด" />
      <div className="ad-glass">
        <Suspense fallback={<p className="mt-6 text-sm opacity-70">กำลังโหลด…</p>}>
          <Inventory searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

async function Inventory({ searchParams }: Pick<PageProps<"/admin/inventory">, "searchParams">) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const statusParam = typeof params.status === "string" ? params.status : "";
  const status = PRODUCT_STATUSES.some((s) => s.value === statusParam) ? (statusParam as ProductStatus) : undefined;
  const catParam = typeof params.cat === "string" ? params.cat : "";

  // listInventory ตรวจสิทธิ์พนักงานเอง (ไม่ใช่พนักงาน → ไปหน้าเข้าสู่ระบบ)
  const [allProducts, categories, session] = await Promise.all([
    listInventory({ q, status }),
    listCategoryCodes(),
    getStaffSession(),
  ]);
  const isAdmin = session.status === "staff" && session.staff.role === "admin";

  // โหมดโฟลเดอร์: แสดงเมื่อไม่ได้ค้นหา/กรอง และยังไม่ได้เปิดโฟลเดอร์ใดอยู่
  const folderMode = !q && !status && !catParam;
  const products = catParam ? allProducts.filter((p) => p.category === catParam) : allProducts;
  const activeCat = categories.find((c) => c.code === catParam);

  return (
    <>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        {/* ค้นหา/กรองผ่าน URL (ใช้ได้แม้ JavaScript ยังโหลดไม่เสร็จ) */}
        <form className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex flex-col gap-1 text-sm">
            ค้นหา
            <input
              name="q"
              defaultValue={q}
              placeholder="รหัส ชื่อ หรือแบรนด์"
              className="rounded border px-3 py-2 text-base"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            สถานะ
            <select name="status" defaultValue={status ?? ""} className="rounded border px-3 py-2 text-base">
              <option value="">ทุกสถานะ</option>
              {PRODUCT_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="rounded border px-4 py-2 text-sm">
            ค้นหา
          </button>
          {(q || status) && (
            <Link href="/admin/inventory" className="px-2 py-2 text-sm underline">
              ล้างตัวกรอง
            </Link>
          )}
        </form>
        {isAdmin && (
          <Link href="/admin/inventory/new" className="rounded bg-black px-4 py-2 text-center text-sm text-white">
            + เพิ่มชุด
          </Link>
        )}
      </div>

      {folderMode ? (
        <FolderGrid products={allProducts} categories={categories} />
      ) : (
        <>
          {catParam && (
            <div className="mt-4 flex items-center justify-between gap-2">
              <Link href="/admin/inventory" className="ad-folder-back">
                ← กลับไปโฟลเดอร์
              </Link>
              <span className="text-sm font-medium">{activeCat?.name_th ?? catParam}</span>
            </div>
          )}

      <p className="mt-4 text-sm opacity-70">ทั้งหมด {products.length} ชุด</p>

      {products.length === 0 ? (
        <p className="mt-6 rounded border border-dashed px-4 py-8 text-center text-sm opacity-70">
          {q || status ? "ไม่พบชุดที่ตรงกับการค้นหา" : "ยังไม่มีชุดในระบบ"}
        </p>
      ) : catParam ? (
        <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
          {products.map((p) => {
            const tile = (
              <>
                <span className="ad-tile-photo">
                  {p.main_image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.main_image_url} alt="" loading="lazy" />
                  ) : (
                    <span className="ad-tile-empty">ยังไม่มีรูป</span>
                  )}
                </span>
                <span className="ad-tile-body">
                  <span className="ad-tile-code">{p.product_code}</span>
                  <b className="ad-tile-name">{p.product_name}</b>
                  <span className="ad-tile-meta">
                    {p.brand ?? "—"} · {p.size ? `ไซซ์ ${p.size}` : "ไม่ระบุไซซ์"}
                  </span>
                  <span className="ad-tile-foot">
                    <span className="ad-tile-price">฿{baht.format(p.rental_1_day)}/วัน</span>
                    <span className="ad-tile-status">{statusLabel(p.status)}</span>
                  </span>
                </span>
              </>
            );
            return (
              <li key={p.id}>
                {isAdmin ? (
                  <Link href={`/admin/inventory/${p.id}`} className="ad-tile">
                    {tile}
                  </Link>
                ) : (
                  <div className="ad-tile">{tile}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className="mt-2 divide-y border-y">
          {products.map((p) => {
            const details = (
              <div className="grid flex-1 gap-1 sm:grid-cols-[8rem_1fr_6rem_10rem_7rem] sm:items-center sm:gap-4">
                <span className="font-mono text-sm font-semibold">{p.product_code}</span>
                <span className="text-sm">
                  {p.product_name}
                  {p.brand && <span className="opacity-60"> · {p.brand}</span>}
                </span>
                <span className="text-sm opacity-80">{p.size ? `ไซซ์ ${p.size}` : "—"}</span>
                <span className="text-sm opacity-80">
                  ฿{baht.format(p.rental_1_day)} / {baht.format(p.rental_3_day)} / {baht.format(p.rental_5_day)}
                </span>
                <span className="text-sm">{statusLabel(p.status)}</span>
              </div>
            );
            return (
              <li key={p.id} className="flex items-center gap-3 py-3">
                {/* รูปกดดูขนาดใหญ่ได้ แยกจากลิงก์แก้ไข */}
                <ProductImage src={p.main_image_url} alt={`${p.product_code} ${p.product_name}`} variant="thumb" />
                {isAdmin ? (
                  <Link href={`/admin/inventory/${p.id}`} className="flex flex-1 rounded px-1 py-1 hover:bg-black/5">
                    {details}
                  </Link>
                ) : (
                  details
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-xs opacity-60">ราคา: 1 วัน / 3 วัน / 5 วัน</p>
        </>
      )}
    </>
  );
}

type FolderProduct = { category: string; main_image_url: string | null };

// หน้าโฟลเดอร์: หนึ่งหมวดสินค้า = หนึ่งโฟลเดอร์ ซ้อนรูปชุดด้านหลัง กดเพื่อเปิดดูชุดในหมวดนั้น
function FolderGrid({
  products,
  categories,
}: {
  products: FolderProduct[];
  categories: { code: string; name_th: string }[];
}) {
  const folders = categories
    .map((c) => {
      const items = products.filter((p) => p.category === c.code);
      return {
        code: c.code,
        name: c.name_th,
        count: items.length,
        covers: items.map((p) => p.main_image_url).filter((u): u is string => !!u).slice(0, 3),
      };
    })
    .filter((f) => f.count > 0);

  if (folders.length === 0) {
    return (
      <p className="mt-6 rounded border border-dashed px-4 py-8 text-center text-sm opacity-70">ยังไม่มีชุดในระบบ</p>
    );
  }

  return (
    <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
      {folders.map((f) => (
        <li key={f.code}>
          <Link href={`/admin/inventory?cat=${encodeURIComponent(f.code)}`} className="ad-folder group">
            <span className="ad-folder-stack" aria-hidden="true">
              {f.covers.map((url, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={url} src={url} alt="" loading="lazy" className={`ad-folder-photo ad-folder-photo-${i}`} />
              ))}
              <span className="ad-folder-back-panel" />
              <span className="ad-folder-front">
                <span className="ad-folder-sticker">{f.code}</span>
              </span>
            </span>
            <span className="ad-folder-label">
              <b>{f.name}</b>
              <small>{f.count} ชุด</small>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
