"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { withDates } from "./booking-links";
import VelaCalendar from "@/components/vela/VelaCalendar";
import VelaDeliveryPicker, { deliveryShortLabel } from "@/components/vela/VelaDeliveryPicker";
import { rangeProblem, rentalDays, type DeliveryMethod } from "@/lib/availability/rules";
import type { TransitByMethod } from "@/lib/availability/service";
import { thaiShortDate, type IsoDate } from "@/lib/calendar/dates";

type Props = {
  today: IsoDate;
  lastSelectableDay: IsoDate;
  transit: TransitByMethod;
  initial: { start?: IsoDate; end?: IsoDate; delivery: DeliveryMethod };
  basePath: string;
  /** มีผลค้นหาแล้ว → ย่อฟอร์มเป็นแถบสรุป ให้เห็นชุดทันที */
  collapsed?: boolean;
  /** กลุ่ม look ที่เลือกจากหน้าแรก (เช่น date-night) ส่งต่อใน URL */
  look?: string;
};

// เลือกวิธีรับ + วันรับ–คืน แล้วค้นหาให้อัตโนมัติ (ไม่ต้องกดปุ่มเพิ่ม)
export default function FindByDateForm({ today, lastSelectableDay, transit, initial, basePath, collapsed = false, look }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(!collapsed);
  const [delivery, setDelivery] = useState<DeliveryMethod>(initial.delivery);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [searching, startSearch] = useTransition();
  // ยังไม่ได้เลือกชุด จึงยังไม่รู้วันทำความสะอาด → ใช้ 0 ตรงนี้ (ฐานข้อมูลคิดวันทำความสะอาดของแต่ละชุดตอนค้นหา)
  const rulesFor = (d: DeliveryMethod) => ({ today, bufferDays: 0, ...transit[d] });

  const search = (s: IsoDate, e: IsoDate, d: DeliveryMethod) => {
    const url = withDates(basePath, s, e, d);
    const withLook = look ? `${url}${url.includes("?") ? "&" : "?"}look=${look}` : url;
    startSearch(() => router.push(withLook, { scroll: false }));
    setOpen(false);
  };

  if (!open && start && end) {
    return (
      <div className="vela-card flex items-center justify-between gap-3 rounded-xl px-4 py-3" aria-live="polite">
        <div className="min-w-0 leading-snug">
          <p className="text-[12px] text-muted">ใช้ชุด · {deliveryShortLabel(delivery)}</p>
          <p className="font-semibold">
            {thaiShortDate(start)} – {thaiShortDate(end)} <span className="font-normal text-muted">· {rentalDays(start, end)} วัน</span>
          </p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="vela-btn-ghost shrink-0 !min-h-[40px] !px-4 text-sm">
          เปลี่ยน
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <VelaDeliveryPicker
        step={1}
        value={delivery}
        transit={transit}
        onChange={(d) => {
          setDelivery(d);
          // เก็บวันเดิมไว้ถ้ายังใช้ได้กับวิธีรับใหม่ (เช่น พัสดุต้องเผื่อวันส่ง) ไม่ล้างทิ้งทุกครั้ง
          if (start && end && rangeProblem(start, end, rulesFor(d), new Set()) === null) {
            search(start, end, d);
          } else if (start || end) {
            setStart(undefined);
            setEnd(undefined);
          }
        }}
      />

      <section aria-labelledby="find-dates">
        <h2 id="find-dates" className="vela-step-title">
          <span className="vela-step-no">2</span>ใช้ชุดวันไหน
        </h2>
        <VelaCalendar
          rules={rulesFor(delivery)}
          lastSelectableDay={lastSelectableDay}
          unavailableDays={[]}
          start={start}
          end={end}
          onChange={(s, e) => {
            setStart(s);
            setEnd(e);
            if (s && e) search(s, e, delivery);
          }}
        />
      </section>

      {searching && (
        <p role="status" className="text-center text-sm text-muted">
          กำลังหาชุดที่ว่าง…
        </p>
      )}
    </div>
  );
}
