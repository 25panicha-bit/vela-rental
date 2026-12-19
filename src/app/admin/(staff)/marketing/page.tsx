import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { requireStaff } from "@/lib/auth/staff";
import { bangkokToday, addDays, thaiShortDate } from "@/lib/calendar/dates";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader, Panel, StatCard } from "@/components/admin/ui";
import Notice from "@/components/admin/Notice";

// Marketing: สรุปแผนคอนเทนต์ 14 วันข้างหน้าตามเป้าหมาย (ยอดวิว/การเข้าชมจาก IG ยังไม่ได้เชื่อมต่อ)
async function MarketingContent() {
  await connection();
  await requireStaff();
  const today = bangkokToday();
  const until = addDays(today, 13);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("content_posts")
    .select("id, post_date, pillar, format, product_code, idea, goal, post_status")
    .gte("post_date", today)
    .lte("post_date", until)
    .order("post_date");
  if (error) return <Notice message={`ยังโหลดแผนคอนเทนต์ไม่ได้ (${error.message}) · ต้องรันไฟล์ migration content_posts ใน Supabase ก่อน`} />;

  const byGoal = (g: string) => data.filter((p) => p.goal === g).length;
  return (
    <>
      <PageHeader
        title="Marketing"
        subtitle="สรุปแผนคอนเทนต์ 14 วันข้างหน้าตามเป้าหมาย"
        actions={<Link href="/admin/content" className="ad-btn-primary">ไปที่ Content Planner</Link>}
      />
      <div className="ad-stats">
        <StatCard label="โพสต์ใน 14 วัน" value={data.length} href="/admin/content" hint={`${thaiShortDate(today)} – ${thaiShortDate(until)}`} />
        <StatCard label="เป้า Booking" value={byGoal("Booking")} hint="โพสต์ที่ตั้งเป้าให้จอง" />
        <StatCard label="เป้า DM / Save" value={byGoal("DM") + byGoal("Save")} hint="ดึงให้ทักหรือเซฟ" />
        <StatCard label="เป้า Trust" value={byGoal("Trust")} hint="สร้างความมั่นใจก่อนเช่า" />
      </div>
      <Panel title="โพสต์ที่กำลังจะมา" count={data.length} empty={data.length === 0} emptyText="ยังไม่มีแผนโพสต์ใน 14 วันนี้">
        {data.map((p) => (
          <div key={p.id} className="ad-row">
            <div className="ad-row-main">
              <p className="ad-row-title">{p.idea}</p>
              <p className="ad-row-meta">{thaiShortDate(p.post_date)} · {p.pillar} · {p.format}{p.product_code ? ` · ${p.product_code}` : ""} · เป้า {p.goal}</p>
            </div>
            <div className="ad-row-side">{p.post_status}</div>
          </div>
        ))}
      </Panel>
    </>
  );
}

export default function MarketingPage() {
  return (
    <Suspense fallback={<p className="ad-muted">กำลังโหลด…</p>}>
      <MarketingContent  />
    </Suspense>
  );
}
