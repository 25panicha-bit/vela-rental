"use client";
import {useActionState,useState} from "react";
import {saveExpense} from "@/app/admin/(staff)/reports/actions";
import {categories} from "@/lib/reports/metrics";
export default function ExpenseForm({today,id}:{today:string;id:string}){
 const [entryId,setEntryId]=useState(id);
 return <ExpenseEntry key={entryId} today={today} id={entryId} onNext={()=>setEntryId(crypto.randomUUID())}/>;
}
function ExpenseEntry({today,id,onNext}:{today:string;id:string;onNext:()=>void}){
 const [state,action,pending]=useActionState(saveExpense,{});
 const entryId=id;
 if(state.ok)return <div role="status" className="rounded-xl border bg-paper p-5"><p>{state.message}</p><button className="mt-3 underline" onClick={onNext}>บันทึกรายการต่อไป</button></div>;
 return <form action={action} className="grid gap-4 rounded-xl border bg-paper p-5">
 <input type="hidden" name="id" value={entryId}/>
 <h2 className="text-xl font-semibold">บันทึกค่าใช้จ่าย</h2>
 <label>วันที่จ่าย<input className="mt-1 w-full border p-2" name="date" type="date" defaultValue={today} max={today} required/></label>
 <label>หมวดหมู่<select name="category" className="mt-1 w-full border p-2">{Object.entries(categories).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>
 <label>จำนวนเงิน (บาท)<input name="amount" type="number" min="0.01" max="999999999.99" step="0.01" className="mt-1 w-full border p-2" required/></label>
 <label>รายละเอียด<textarea name="note" maxLength={500} className="mt-1 w-full border p-2" placeholder="เช่น ค่าซักชุด 3 ตัว" required/></label>
 <p className="text-xs text-muted">บันทึกยอดที่จ่ายจริงครั้งเดียว หมวดซื้อชุดแยกจากค่าใช้จ่ายดำเนินงาน</p>
 {state.message&&<p role="alert">{state.message}</p>}
 <button disabled={pending} className="rounded-lg bg-cherry px-5 py-3 text-paper">{pending?"กำลังบันทึก…":"บันทึกค่าใช้จ่าย"}</button>
 </form>;
}
