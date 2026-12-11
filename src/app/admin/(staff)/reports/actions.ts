"use server";
import {requireAdmin} from "@/lib/auth/staff";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {validateExpense} from "@/lib/reports/metrics";
import {revalidatePath} from "next/cache";
export type ExpenseState={ok?:boolean;message?:string};
export async function saveExpense(_prev:ExpenseState,form:FormData):Promise<ExpenseState>{
 const staff=await requireAdmin();
 const entry=validateExpense(Object.fromEntries(form));
 if(!entry)return {message:"กรอกวันที่ไม่เกินวันนี้ จำนวนเงินมากกว่า 0 ไม่เกิน 2 ตำแหน่ง และรายละเอียดให้ครบ"};
 const db=await createSupabaseServerClient();
 const {error}=await db.from("store_expenses").insert({...entry,created_by:staff.userId});
 if(error?.code==="23505"){
  const {data}=await db.from("store_expenses").select("expense_date,category,amount,note,created_by").eq("id",entry.id).maybeSingle();
  if(!data||data.created_by!==staff.userId||data.expense_date!==entry.expense_date||data.category!==entry.category||Number(data.amount)!==entry.amount||data.note!==entry.note)return {message:"รายการเดิมมีข้อมูลต่างกัน กรุณารีเฟรชก่อนบันทึกใหม่"};
 }else if(error)return {message:"บันทึกไม่สำเร็จ กรุณาลองใหม่"};
 revalidatePath("/admin/reports");return {ok:true,message:"บันทึกค่าใช้จ่ายแล้ว"};
}
