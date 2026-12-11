"use client";

import { DELIVERY_OPTIONS, type DeliveryMethod } from "@/lib/availability/rules";
import type { TransitByMethod } from "@/lib/availability/service";

function DeliveryIcon({ method }: { method: DeliveryMethod }) {
  const p = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (method === "pickup") return <svg {...p}><path d="M4 10h16l-1-5H5l-1 5Z"/><path d="M5 10v9h14v-9"/><path d="M10 19v-5h4v5"/></svg>;
  if (method === "messenger") return <svg {...p}><circle cx="6.5" cy="17" r="2.5"/><circle cx="17.5" cy="17" r="2.5"/><path d="M9 17h6l-2-6H9.5M15 11h3l2 4"/><path d="M13 7h3l1 4"/></svg>;
  return <svg {...p}><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5v-9Z"/><path d="m3.5 7.5 8.5 4.5 8.5-4.5M12 12v9"/></svg>;
}
const SHORT_LABEL: Record<DeliveryMethod, string> = { pickup: "รับเอง", messenger: "แมส", parcel: "พัสดุ" };

export function deliveryShortLabel(d: DeliveryMethod) {
  return SHORT_LABEL[d];
}

// ข้อความอธิบายวิธีรับ จากวันขนส่งที่ตั้งค่าในระบบ (ไม่เขียนตัวเลขตายตัว)
export function deliveryNote(t: { outboundDays: number; returnTransitDays: number }) {
  if (t.outboundDays === 0 && t.returnTransitDays === 0) return "รับ–คืนตามวันที่เลือก";
  const parts = [];
  if (t.outboundDays > 0) parts.push(`ชุดออกจากร้านก่อนวันรับ ${t.outboundDays} วัน`);
  if (t.returnTransitDays > 0) parts.push(`ส่งกลับใช้เวลา ${t.returnTransitDays} วัน`);
  return parts.join(" · ");
}

const FEE_NOTE: Record<DeliveryMethod, string> = {
  pickup: "ไม่มีค่าส่ง",
  messenger: "ค่าส่งแอดมินแจ้งตามจริง",
  parcel: "ค่าส่งแอดมินแจ้งตามจริง",
};

// เลือกวิธีรับชุด: ปุ่มใหญ่ 3 ปุ่มเรียงแถวเดียว กดง่ายด้วยนิ้วโป้ง
export default function VelaDeliveryPicker({
  value,
  onChange,
  transit,
  legend = "รับชุดยังไง",
  step,
}: {
  value: DeliveryMethod;
  onChange: (d: DeliveryMethod) => void;
  transit: TransitByMethod;
  legend?: string;
  step?: number;
}) {
  return (
    <fieldset>
      <legend className="vela-step-title">
        {step ? <span className="vela-step-no">{step}</span> : null}
        {legend}
      </legend>
      <div className="grid grid-cols-3 gap-2">
        {DELIVERY_OPTIONS.map((o) => {
          const active = value === o.value;
          return (
            <label
              key={o.value}
              className={`flex min-h-[64px] cursor-pointer flex-col items-center justify-center rounded-xl border-[1.5px] px-1 py-2 text-center transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cherry ${
                active ? "border-cherry bg-cherry text-paper" : "border-line bg-paper text-ink hover:border-ink/40"
              }`}
            >
              <input type="radio" name="delivery" value={o.value} checked={active} onChange={() => onChange(o.value)} className="sr-only" />
              <DeliveryIcon method={o.value} />
              <span className="mt-1 text-[15px] font-medium leading-tight">{o.label}</span>
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-[13px] leading-5 text-muted">
        {deliveryNote(transit[value])} · {FEE_NOTE[value]}
      </p>
    </fieldset>
  );
}
