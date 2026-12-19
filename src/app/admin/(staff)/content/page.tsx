import { Suspense } from "react";
import { connection } from "next/server";
import { requireStaff } from "@/lib/auth/staff";
import { bangkokToday, thaiShortDate } from "@/lib/calendar/dates";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader, Panel } from "@/components/admin/ui";
import Notice from "@/components/admin/Notice";
import { addContentPostAction } from "./actions";

// Content Planner: ตารางโพสต์ตามคอลัมน์ที่กำหนดไว้ (วัน / Pillar / Format / Product / Hook / เป้า / สถานะ)
const PILLARS = ["Sell", "Style", "Trust", "Engage", "Brand"];
const FORMATS = ["Reel", "Carousel", "Story", "Photo", "Try-on", "GRWM"];
const GOALS = ["Reach", "Engagement", "Save", "DM", "Booking", "Trust", "Brand Awareness"];
const STATUSES: Record<string, string> = { idea: "ไอเดีย", shoot: "ถ่ายแล้ว", editing: "กำลังตัด", ready: "พร้อมโพสต์", posted: "โพสต์แล้ว" };

async function ContentPlannerContent({ searchParams }: PageProps<"/admin/content">) {
  await connection();
  await requireStaff();
  const sp = await searchParams;
  const saved = typeof sp.saved === "string";
  const today = bangkokToday();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("content_posts")
    .select("id, post_date, pillar, format, product_code, idea, hook, goal, post_status")
    .gte("post_date", today)
    .order("post_date")
    .limit(100);
  if (error) return <Notice message={`ยังโหลดแผนคอนเทนต์ไม่ได้ (${error.message}) · ต้องรันไฟล์ migration content_posts ใน Supabase ก่อน`} />;

  return (
    <>
      <PageHeader title="Content Planner" subtitle="วางแผนโพสต์ทุกชิ้นให้ตอบได้ว่า 'โพสต์นี้ทำไปเพื่ออะไร'" />
      <form action={addContentPostAction} className="ad-panel ad-form">
        <h2>+ เพิ่มโพสต์</h2>
        <div className="ad-form-grid">
          <label>วันที่<input type="date" name="post_date" defaultValue={today} required /></label>
          <label>Pillar<select name="pillar">{PILLARS.map((p) => <option key={p}>{p}</option>)}</select></label>
          <label>Format<select name="format">{FORMATS.map((f) => <option key={f}>{f}</option>)}</select></label>
          <label>Product code<input name="product_code" placeholder="TH-DR-001" /></label>
          <label>เป้าหมาย<select name="goal">{GOALS.map((g) => <option key={g}>{g}</option>)}</select></label>
          <label className="ad-span-2">Content idea<input name="idea" required maxLength={500} /></label>
          <label className="ad-span-2">Hook<input name="hook" maxLength={300} /></label>
        </div>
        <button type="submit" className="ad-btn-primary">บันทึกโพสต์</button>
        {saved && <p className="ad-muted">บันทึกแล้ว</p>}
      </form>
      <Panel title="แผนโพสต์ตั้งแต่วันนี้เป็นต้นไป" count={data.length} empty={data.length === 0} emptyText="ยังไม่มีแผนโพสต์">
        {data.map((p) => (
          <div key={p.id} className="ad-row">
            <div className="ad-row-main">
              <p className="ad-row-title">{p.idea}</p>
              <p className="ad-row-meta">{thaiShortDate(p.post_date)} · {p.pillar} · {p.format}{p.product_code ? ` · ${p.product_code}` : ""} · {p.goal}{p.hook ? ` · Hook: ${p.hook}` : ""}</p>
            </div>
            <div className="ad-row-side">{STATUSES[p.post_status] ?? p.post_status}</div>
          </div>
        ))}
      </Panel>
    </>
  );
}

export default function ContentPlannerPage(props: PageProps<"/admin/content">) {
  return (
    <Suspense fallback={<p className="ad-muted">กำลังโหลด…</p>}>
      <ContentPlannerContent {...props} />
    </Suspense>
  );
}
