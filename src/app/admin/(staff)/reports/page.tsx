import {Suspense} from "react";
import {randomUUID} from "node:crypto";
import {requireAdmin} from "@/lib/auth/staff";
import {getReport} from "@/lib/reports/service";
import {reportRange,categories} from "@/lib/reports/metrics";
import {bangkokToday} from "@/lib/calendar/dates";
import ExpenseForm from "@/components/admin/ExpenseForm";
export const metadata={title:"รายงานร้าน · Admin"};
const money=(n:number)=>"฿"+n.toLocaleString("th-TH",{minimumFractionDigits:2,maximumFractionDigits:2});
export default function Page({searchParams}:PageProps<"/admin/reports">){return <section className="mx-auto w-full max-w-6xl px-4 py-6"><Suspense fallback={<p>กำลังสรุปรายงาน…</p>}><Report searchParams={searchParams}/></Suspense></section>;}
async function Report({searchParams}:Pick<PageProps<"/admin/reports">,"searchParams">){
 await requireAdmin();const params=await searchParams;const today=bangkokToday();const range=reportRange(params.from,params.to,today);
 const {totals:t,expenses}=await getReport(range.from,range.to);
 const cards=[["ยอดจองใหม่",t.bookings+" รายการ"],["รอชำระ (จากยอดจองใหม่)",t.pending+" รายการ"],["ยกเลิก / หมดอายุ",t.cancelled+" รายการ"],["งานจบในช่วงนี้",t.completed+" รายการ"],["เงินรับจริง รวมเงินประกัน",money(t.received)],["เงินคืนจริง รวมคืนประกัน",money(t.refunds)],["รายได้จากงานจบ ไม่รวมประกัน",money(t.earned)],["ค่าใช้จ่ายดำเนินงานที่บันทึก",money(t.operating)],["กำไรเบื้องต้นจากงานจบ",money(t.profit)],["จ่ายซื้อชุด / สินทรัพย์",money(t.purchases)],["เงินสดเคลื่อนไหวสุทธิ",money(t.cashAfterExpenses)]];
 return <><div className="admin-welcome"><p className="admin-welcome-kicker">YOUR NUMBERS, MADE CLEAR.</p><h1>รายงานร้าน</h1><p className="mt-2">ยอดจอง เงินเข้า และค่าใช้จ่ายในที่เดียว · เวลาไทย</p></div>
 <form className="my-6 flex flex-wrap items-end gap-3"><label>ตั้งแต่<input className="ml-2 border p-2" type="date" name="from" defaultValue={range.from} max={today} required/></label><label>ถึง<input className="ml-2 border p-2" type="date" name="to" defaultValue={range.to} max={today} required/></label><button className="rounded-lg bg-cherry px-5 py-3 text-paper">ดูรายงาน</button></form>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{cards.map(([label,value])=><article className="rounded-xl border bg-paper p-5" key={label}><p className="text-sm text-muted">{label}</p><p className="mt-3 text-2xl font-semibold">{value}</p></article>)}</div>
 <div className="my-6 rounded-xl border bg-paper p-5 text-sm leading-7"><h2 className="font-semibold">อ่านตัวเลขอย่างไร</h2><p>รายได้ของงานจบ = ค่าเช่าหักส่วนลดและสิทธิ์แลกแต้ม + ค่าส่งที่เรียกเก็บ + ค่าปรับ/ค่าเสียหาย − เงินคืนค่าเช่าที่อนุมัติของงานนั้น (ไม่รวมคืนประกัน) ใช้วันที่ปิดงาน และอาจเปลี่ยนเมื่อมีการคืนเงินย้อนหลัง</p><p>กำไรเบื้องต้นหักค่าใช้จ่ายดำเนินงานที่คุณบันทึกตามวันที่จ่าย ยังไม่หักค่าเสื่อมราคาชุด ภาษี และค่าใช้จ่ายที่ยังไม่ได้บันทึก จึงไม่ใช่กำไรบัญชีสุทธิ</p><p>เงินสดเคลื่อนไหวสุทธิ = เงินรับ − เงินคืน − ค่าใช้จ่าย − ซื้อชุด ยังรวมเงินประกันที่ต้องคืน ไม่ใช่กำไรหรือยอดคงเหลือบัญชีธนาคาร</p><p>รายการรับเงินใช้วันที่อนุมัติชำระ หากยังไม่มีการจองที่ปิดงาน รายได้ของงานจบจะเป็นศูนย์</p></div>
 <div className="grid gap-6 lg:grid-cols-[1fr_2fr]"><ExpenseForm today={today} id={randomUUID()}/><div><h2 className="mb-4 text-xl font-semibold">ค่าใช้จ่ายที่บันทึก ({expenses.length})</h2>{!expenses.length?<p className="rounded-xl border bg-paper p-6">ยังไม่มีค่าใช้จ่ายในช่วงนี้ ยอดศูนย์ไม่ได้หมายความว่าไม่มีต้นทุน</p>:<ul className="divide-y rounded-xl border bg-paper">{expenses.map(e=><li className="p-4" key={e.id}><div className="flex justify-between gap-3"><strong>{categories[e.category]}</strong><span>{money(Number(e.amount))}</span></div><p className="break-words text-sm">{e.note}</p><p className="mt-1 text-xs text-muted">{e.expense_date}</p></li>)}</ul>}</div></div></>;
}
