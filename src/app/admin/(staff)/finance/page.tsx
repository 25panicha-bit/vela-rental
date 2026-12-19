import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireStaff } from "@/lib/auth/staff";
import { bangkokToday, startOfMonth, thaiShortDate } from "@/lib/calendar/dates";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader, Panel, StatCard } from "@/components/admin/ui";

// การเงิน: ยอดรับชำระเดือนนี้ สลิปที่รอตรวจ และค่าใช้จ่ายเดือนนี้ (บันทึกค่าใช้จ่ายได้ที่หน้ารายงาน)
const baht = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });

export default function FinancePage() {
  return (
    <>
      <PageHeader
        title="การเงิน"
        subtitle="รับชำระ สลิปที่รอตรวจ และค่าใช้จ่ายของเดือนนี้"
        actions={<Link href="/admin/reports" className="ad-btn-primary">+ บันทึกค่าใช้จ่าย</Link>}
      />
      <Suspense fallback={<p className="ad-muted">กำลังโหลด…</p>}>
        <FinanceSummary />
      </Suspense>
    </>
  );
}

async function FinanceSummary() {
  await connection();
  await requireStaff();
  const monthStart = startOfMonth(bangkokToday());
  const supabase = await createSupabaseServerClient();

  const [approved, waiting, expenses] = await Promise.all([
    supabase
      .from("payments")
      .select("amount")
      .eq("status", "approved")
      .eq("payment_type", "customer_payment")
      .gte("verified_at", `${monthStart}T00:00:00+07:00`),
    supabase
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("status", "waiting_verification"),
    supabase
      .from("store_expenses")
      .select("id, expense_date, category, amount, note")
      .gte("expense_date", monthStart)
      .order("expense_date", { ascending: false })
      .limit(50),
  ]);
  if (approved.error) throw new Error(`Could not load payments: ${approved.error.message}`);
  if (waiting.error) throw new Error(`Could not count slips: ${waiting.error.message}`);
  if (expenses.error) throw new Error(`Could not load expenses: ${expenses.error.message}`);

  const received = approved.data.reduce((sum, p) => sum + Number(p.amount), 0);
  const spent = expenses.data.reduce((sum, e) => sum + Number(e.amount), 0);

  return (
    <>
      <div className="ad-stats">
        <StatCard label="รับชำระเดือนนี้" value={`฿${baht.format(received)}`} tone="ok" hint="เฉพาะสลิปที่ตรวจแล้ว" />
        <StatCard label="ค่าใช้จ่ายเดือนนี้" value={`฿${baht.format(spent)}`} hint="ซัก ซ่อม ส่ง โฆษณา อื่น ๆ" />
        <StatCard label="สลิปรอตรวจ" value={waiting.count ?? 0} href="/admin/bookings" tone={(waiting.count ?? 0) > 0 ? "alert" : "neutral"} />
      </div>
      <Panel title="ค่าใช้จ่ายเดือนนี้" count={expenses.data.length} empty={expenses.data.length === 0} emptyText="ยังไม่มีค่าใช้จ่ายในเดือนนี้">
        {expenses.data.map((e) => (
          <div key={e.id} className="ad-row">
            <div className="ad-row-main">
              <p className="ad-row-title">{e.note}</p>
              <p className="ad-row-meta">{thaiShortDate(e.expense_date)}</p>
            </div>
            <div className="ad-row-side">฿{baht.format(Number(e.amount))}</div>
          </div>
        ))}
      </Panel>
    </>
  );
}
