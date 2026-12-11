"use client";

import { THAI_WEEKDAYS, thaiMonthYear, thaiShortDate, type IsoDate } from "@/lib/calendar/dates";
import { rentalDays, type RangeRules } from "@/lib/availability/rules";
import { monthDays, useRangePicker } from "./useRangePicker";

type Props = {
  rules: RangeRules;
  lastSelectableDay: IsoDate;
  unavailableDays?: IsoDate[];
  start?: IsoDate;
  end?: IsoDate;
  onChange: (start: IsoDate | undefined, end: IsoDate | undefined) => void;
};

// ปฏิทินเลือกวันรับ–คืน แบบเว็บจองโรงแรม: กดวันรับ แล้วกดวันคืน
// วันที่เลือกไม่ได้ถูกปิดตามกฎ (ไม่ว่าง / ช่วงทำความสะอาด / ขนส่ง / เร็วเกินไป) — เซิร์ฟเวอร์ตรวจซ้ำทุกครั้ง
export default function DateRangePicker({ rules, lastSelectableDay, unavailableDays = [], start, end, onChange }: Props) {
  const picker = useRangePicker({ rules, lastSelectableDay, unavailableDays, start, end, onChange });
  const { month, nextMonth, canPrev, hasNext, choosingEnd, selectable, pick } = picker;

  function renderMonth(m: IsoDate) {
    return (
      <div className="w-full">
        <div className="mb-2 text-center text-sm font-semibold">{thaiMonthYear(m)}</div>
        <div className="grid grid-cols-7 text-center text-xs opacity-60">
          {THAI_WEEKDAYS.map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center text-sm">
          {monthDays(m).map((day, i) => {
            if (!day) return <div key={`blank-${i}`} />;
            const isStart = day === start;
            const isEnd = day === end;
            const inRange = start && end && day > start && day < end;
            const busy = picker.isBusy(day);
            const enabled = selectable(day);
            const past = day < rules.today;
            return (
              <button
                key={day}
                type="button"
                disabled={!enabled}
                onClick={() => pick(day)}
                aria-pressed={isStart || isEnd}
                aria-label={`${thaiShortDate(day)}${busy ? " ไม่ว่าง" : ""}`}
                className={[
                  "relative mx-auto flex h-10 w-full items-center justify-center",
                  inRange ? "bg-black/10" : "",
                  isStart || isEnd ? "rounded-full bg-black font-semibold text-white" : "",
                  day === rules.today && !isStart && !isEnd ? "font-semibold underline" : "",
                  enabled && !isStart && !isEnd ? "rounded-full hover:bg-black/10" : "",
                  !enabled ? "cursor-not-allowed text-black/25" : "",
                  busy && !past ? "line-through decoration-black/40" : "",
                ].join(" ")}
              >
                {Number(day.slice(8))}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={picker.prev}
          disabled={!canPrev}
          className="rounded px-3 py-1 text-lg disabled:opacity-20"
          aria-label="เดือนก่อนหน้า"
        >
          ‹
        </button>
        <span className="text-xs opacity-60">{choosingEnd ? "เลือกวันคืน" : "เลือกวันรับ"}</span>
        <button
          type="button"
          onClick={picker.next}
          disabled={!hasNext}
          className="rounded px-3 py-1 text-lg disabled:opacity-20"
          aria-label="เดือนถัดไป"
        >
          ›
        </button>
      </div>

      {/* มือถือ 1 เดือน, จอใหญ่ 2 เดือนเคียงกัน */}
      <div className="flex gap-6">
        {renderMonth(month)}
        {hasNext && <div className="hidden w-full md:block">{renderMonth(nextMonth)}</div>}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
        <div>
          <span className="opacity-60">รับ</span> <strong>{start ? thaiShortDate(start) : "—"}</strong>
          <span className="mx-2 opacity-40">→</span>
          <span className="opacity-60">คืน</span> <strong>{end ? thaiShortDate(end) : "—"}</strong>
          {start && end && <span className="ml-2 opacity-70">· {rentalDays(start, end)} วัน</span>}
        </div>
        {(start || end) && (
          <button type="button" onClick={() => onChange(undefined, undefined)} className="text-xs underline">
            ล้างวันที่
          </button>
        )}
      </div>
      {unavailableDays.length > 0 && (
        <p className="mt-2 text-xs opacity-60">วันที่มีขีดฆ่า = ไม่ว่าง · วันจางกดไม่ได้ (รวมวันขนส่งและทำความสะอาดตามกฎร้าน)</p>
      )}
    </div>
  );
}
