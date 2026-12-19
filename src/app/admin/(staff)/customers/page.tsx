import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireStaff } from "@/lib/auth/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader, Panel } from "@/components/admin/ui";

// ลูกค้า: รายชื่อ + ช่องทางติดต่อ + สถานะยืนยันตัวตน (ไม่แสดงรูปบัตรหรือเลขบัตร)
const ID_LABEL: Record<string, string> = {
  verified: "ยืนยันแล้ว",
  pending: "รอตรวจ",
  rejected: "ไม่ผ่าน",
  revoked: "ถูกยกเลิก",
  not_started: "ยังไม่ส่ง",
};

export default function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  return (
    <>
      <PageHeader title="ลูกค้า" subtitle="ค้นหาลูกค้า ช่องทางติดต่อ และสถานะการยืนยันตัวตน" />
      <Suspense fallback={<p className="ad-muted">กำลังโหลด…</p>}>
        <CustomerList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function CustomerList({ searchParams }: Pick<PageProps<"/admin/customers">, "searchParams">) {
  await connection();
  await requireStaff();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.replace(/[,()*%\\]/g, " ").trim() : "";

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("customers")
    .select("id, name, phone, instagram, line_display_name, identity_verification_status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (q) {
    const p = `%${q}%`;
    query = query.or(`name.ilike.${p},phone.ilike.${p},instagram.ilike.${p},line_display_name.ilike.${p}`);
  }
  const { data, error } = await query;
  if (error) throw new Error(`Could not load customers: ${error.message}`);

  return (
    <>
      <form className="ad-filter" action="/admin/customers">
        <input name="q" defaultValue={q} placeholder="ค้นหาชื่อ เบอร์ IG หรือ LINE" aria-label="ค้นหาลูกค้า" />
        <button type="submit" className="ad-btn-primary">ค้นหา</button>
        {q && <Link href="/admin/customers" className="ad-side-link">ล้างการค้นหา</Link>}
      </form>
      <Panel title="รายชื่อลูกค้า" count={data.length} empty={data.length === 0} emptyText="ยังไม่พบลูกค้า">
        {data.map((c) => (
          <div key={c.id} className="ad-row">
            <div className="ad-row-main">
              <p className="ad-row-title">{c.name || c.line_display_name || "ไม่ระบุชื่อ"}</p>
              <p className="ad-row-meta">
                {[c.phone, c.instagram && `IG ${c.instagram}`, c.line_display_name && `LINE ${c.line_display_name}`]
                  .filter(Boolean)
                  .join(" · ") || "ยังไม่มีช่องทางติดต่อ"}
              </p>
            </div>
            <div className="ad-row-side">
              <span className={`ad-pill ${c.identity_verification_status === "verified" ? "ad-pill-ok" : "ad-pill-warn"}`}>
                {ID_LABEL[c.identity_verification_status] ?? c.identity_verification_status}
              </span>
            </div>
          </div>
        ))}
      </Panel>
    </>
  );
}
