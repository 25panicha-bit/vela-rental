import "server-only";
import {requireAdmin} from "@/lib/auth/staff";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {calculateReport,type Expense} from "./metrics";
export async function getReport(from:string,to:string){
 await requireAdmin();const db=await createSupabaseServerClient();
 // Paginate instead of silently showing only the latest 200 bookings.
 async function readAll<T>(get:(start:number,end:number)=>PromiseLike<{data:T[]|null;error:unknown}>){
  const all:T[]=[];for(let start=0;;start+=1000){const r=await get(start,start+999);if(r.error)throw new Error("โหลดรายงานไม่สำเร็จ กรุณาลองใหม่");all.push(...(r.data??[]));if((r.data??[]).length<1000)return all;if(start>=99000)throw new Error("ข้อมูลมากเกินช่วงรายงานที่รองรับ กรุณาติดต่อผู้ดูแล");}
 }
 const [bookings,payments,expenses]=await Promise.all([
  readAll((s,e)=>db.from("bookings").select("id,status,created_at,completed_at,rental_fee,discount,reward_coverage,delivery_fee,late_fee,damage_fee,deposit_amount").order("id").range(s,e)),
  readAll((s,e)=>db.from("payments").select("booking_id,payment_type,status,amount,verified_at").order("id").range(s,e)),
  readAll((s,e)=>db.from("store_expenses").select("id,expense_date,category,amount,note").gte("expense_date",from).lte("expense_date",to).order("id").range(s,e))
 ]);
 return {totals:calculateReport(bookings,payments,expenses as Expense[],from,to),expenses:(expenses as Expense[]).sort((a,b)=>b.expense_date.localeCompare(a.expense_date))};
}
