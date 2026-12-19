import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requireStaff } from "@/lib/auth/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader, Panel } from "@/components/admin/ui";

// ตั้งค่า: รายชื่อทีมงานและสิทธิ์ (อ่านอย่างเดียว การแก้ไขสิทธิ์ทำที่ฐานข้อมูลโดยแอดมิน)
const ROLE: Record<string, string> = { admin: "แอดมิน", staff: "พนักงาน" };

async function SettingsContent() {
  await connection();
  const staff = await requireStaff();
  if (staff.role !== "admin") redirect("/admin");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("staff_profiles")
    .select("display_name, role, can_view_identity_documents, can_adjust_membership_tier")
    .order("created_at");
  if (error) throw new Error(`Could not load staff: ${error.message}`);

  return (
    <>
      <PageHeader title="ตั้งค่า" subtitle="ทีมงานและสิทธิ์การเข้าถึงข้อมูล" />
      <Panel title="ทีมงาน" count={data.length} empty={data.length === 0} emptyText="ยังไม่มีทีมงาน">
        {data.map((s) => (
          <div key={s.display_name} className="ad-row">
            <div className="ad-row-main">
              <p className="ad-row-title">{s.display_name}</p>
              <p className="ad-row-meta">
                {ROLE[s.role] ?? s.role}
                {s.can_view_identity_documents ? " · ดูเอกสารยืนยันตัวตนได้" : ""}
                {s.can_adjust_membership_tier ? " · ปรับระดับสมาชิกได้" : ""}
              </p>
            </div>
          </div>
        ))}
      </Panel>
    </>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<p className="ad-muted">กำลังโหลด…</p>}>
      <SettingsContent  />
    </Suspense>
  );
}
