import { isIsoDate, bangkokToday } from "@/lib/calendar/dates";
export const categories = {laundry:"ค่าซัก",repair:"ค่าซ่อม",shipping:"ค่าส่งที่ร้านออก",advertising:"ค่าโฆษณา",other:"อื่น ๆ",purchase:"ซื้อชุด / สินทรัพย์"} as const;
export type ExpenseCategory = keyof typeof categories;
export type Expense = {id:string;expense_date:string;category:ExpenseCategory;amount:number;note:string};
export type ReportBooking = {id:string;status:string;created_at:string;completed_at:string|null;rental_fee:number;discount:number;reward_coverage:number;delivery_fee:number;late_fee:number;damage_fee:number;deposit_amount:number};
export type ReportPayment = {booking_id:string;payment_type:string;status:string;amount:number;verified_at:string|null};
export function dateInBangkok(value:string){ return value.length===10?value:new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Bangkok"}).format(new Date(value)); }
export function reportRange(from:unknown,to:unknown,today=bangkokToday()){
 const start=isIsoDate(from)?from:today.slice(0,7)+"-01";
 const end=isIsoDate(to)?to:today;
 if(start>end || end>today) return {from:today.slice(0,7)+"-01",to:today};
 return {from:start,to:end};
}
const cents=(n:number)=>Math.round(Number(n)*100);
export function calculateReport(bookings:ReportBooking[],payments:ReportPayment[],expenses:Expense[],from:string,to:string){
 const inside=(v:string|null)=>!!v&&dateInBangkok(v)>=from&&dateInBangkok(v)<=to;
 const approved=payments.filter(p=>p.status==="approved");
 const paidPeriod=approved.filter(p=>inside(p.verified_at));
 const received=paidPeriod.filter(p=>p.payment_type==="customer_payment").reduce((s,p)=>s+cents(p.amount),0);
 const refunds=paidPeriod.filter(p=>p.payment_type!=="customer_payment").reduce((s,p)=>s+cents(p.amount),0);
 const completed=bookings.filter(b=>b.status==="completed"&&inside(b.completed_at));
 const earned=completed.reduce((sum,b)=>{
  const rentRefund=approved.filter(p=>p.booking_id===b.id&&p.payment_type==="refund").reduce((s,p)=>s+cents(p.amount),0);
  return sum+Math.max(0,cents(b.rental_fee)-cents(b.discount)-cents(b.reward_coverage)+cents(b.delivery_fee)+cents(b.late_fee)+cents(b.damage_fee)-rentRefund);
 },0);
 const selected=expenses.filter(e=>inside(e.expense_date));
 const running=selected.filter(e=>e.category!=="purchase").reduce((s,e)=>s+cents(e.amount),0);
 const purchases=selected.filter(e=>e.category==="purchase").reduce((s,e)=>s+cents(e.amount),0);
 const booked=bookings.filter(b=>inside(b.created_at));
 return {bookings:booked.length,cancelled:booked.filter(b=>b.status==="cancelled"||b.status==="expired").length,pending:booked.filter(b=>b.status==="pending_payment").length,completed:completed.length,received:received/100,refunds:refunds/100,earned:earned/100,operating:running/100,purchases:purchases/100,profit:(earned-running)/100,cashAfterExpenses:(received-refunds-running-purchases)/100};
}
export function validateExpense(input:Record<string,unknown>,today=bangkokToday()){
 const date=String(input.date??"");const category=String(input.category??"");
 const raw=String(input.amount??"");const note=String(input.note??"").trim();
 const id=String(input.id??"");
 if(!isIsoDate(date)||date>today||!Object.hasOwn(categories,category)||!/^\d{1,9}(\.\d{1,2})?$/.test(raw)||Number(raw)<=0||!note||note.length>500||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return null;
 return {id,expense_date:date,category:category as ExpenseCategory,amount:Number(raw),note};
}
