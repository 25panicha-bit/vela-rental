"use client";

import {
  THAI_WEEKDAYS,
  thaiMonthYear,
  thaiShortDate,
  type IsoDate,
} from "@/lib/calendar/dates";
import { rentalDays, type RangeRules } from "@/lib/availability/rules";
import { monthDays, useRangePicker } from "@/components/booking/useRangePicker";

type Props = {
  rules: RangeRules;
  lastSelectableDay: IsoDate;
  unavailableDays: IsoDate[];
  start?: IsoDate;
  end?: IsoDate;
  onChange: (start: IsoDate | undefined, end: IsoDate | undefined) => void;
};

// ปฏิทินแบบหน้าสมุดแพลนเนอร์ — ตรรกะเดียวกับปฏิทินเดิม (useRangePicker) เปลี่ยนเฉพาะหน้าตา
export default function VelaCalendar({
  rules,
  lastSelectableDay,
  unavailableDays,
  start,
  end,
  onChange,
}: Props) {
  const picker = useRangePicker({
    rules,
    lastSelectableDay,
    unavailableDays,
    start,
    end,
    onChange,
  });
  const { month, nextMonth, canPrev, hasNext, choosingEnd } = picker;

  function renderMonth(m: IsoDate) {
    return (
      <div className="w-full">
        <p className="mb-2 text-center text-base font-semibold text-ink">
          {thaiMonthYear(m)}
        </p>
        <div className="grid grid-cols-7 text-center text-[11px] text-muted">
          {THAI_WEEKDAYS.map((w, i) => (
            <div
              key={w}
              className={`py-1 ${i === 0 ? "text-cherry" : ""}`}
            >
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center">
          {monthDays(m).map((day, i) => {
            if (!day) return <div key={`blank-${i}`} />;
            const isStart = day === start;
            const isEnd = day === end;
            const picked = isStart || isEnd;
            const inRange = Boolean(start && end && day > start && day < end);
            const busy = picker.isBusy(day);
            const enabled = picker.selectable(day);
            const past = day < rules.today;
            const isToday = day === rules.today;
            return (
              <button
                key={day}
                type="button"
                disabled={!enabled}
                onClick={() => picker.pick(day)}
                aria-pressed={picked}
                aria-label={`${thaiShortDate(day)}${isStart ? " วันรับ" : isEnd ? " วันคืน" : ""}${busy && !past ? " ไม่ว่าง" : ""}${!enabled && !busy ? " เลือกไม่ได้" : ""}`}
                className={[
                  "vela-focus relative mx-auto flex h-11 w-full items-center justify-center text-[15px]",
                  inRange ? "vela-highlight" : "",
                  isStart && end && end !== start
                    ? "bg-[linear-gradient(90deg,transparent_50%,rgb(245_214_220/0.95)_50%)] bg-[length:100%_58%] bg-center bg-no-repeat"
                    : "",
                  isEnd && start && end !== start
                    ? "bg-[linear-gradient(90deg,rgb(245_214_220/0.95)_50%,transparent_50%)] bg-[length:100%_58%] bg-center bg-no-repeat"
                    : "",
                  !enabled ? "cursor-not-allowed text-ink/25" : "",
                ].join(" ")}
              >
                <span
                  className={[
                    "relative flex h-9 w-9 items-center justify-center",
                    picked
                      ? "vela-circled bg-cherry font-semibold text-paper"
                      : "",
                    enabled && !picked
                      ? "vela-circled hover:bg-cream"
                      : "",
                    isToday && !picked
                      ? "font-semibold underline underline-offset-4"
                      : "",
                  ].join(" ")}
                >
                  {Number(day.slice(8))}
                  {busy && !past && !picked && (
                    <span
                      aria-hidden
                      className="absolute -right-0.5 -top-1 text-[12px] leading-none text-muted"
                    >
                      ×
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="vela-card relative px-3 pb-3 pt-3 md:px-5">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={picker.prev}
          disabled={!canPrev}
          aria-label="เดือนก่อนหน้า"
          className="vela-focus h-10 w-10 rounded-full text-xl text-ink hover:bg-cream disabled:opacity-20"
        >
          ‹
        </button>
        <p
          aria-live="polite"
          className="rounded-full bg-cream px-4 py-1 text-sm font-medium text-ink"
        >
          {choosingEnd
            ? "แตะวันคืนชุด"
            : start && end
              ? "เลือกวันแล้ว ✓"
              : "แตะวันรับชุด"}
        </p>
        <button
          type="button"
          onClick={picker.next}
          disabled={!hasNext}
          aria-label="เดือนถัดไป"
          className="vela-focus h-10 w-10 rounded-full text-xl text-ink hover:bg-cream disabled:opacity-20"
        >
          ›
        </button>
      </div>

      {/* มือถือ 1 เดือน, จอใหญ่ 2 เดือนเคียงกัน */}
      <div className="flex gap-8">
        {renderMonth(month)}
        {hasNext && (
          <div className="hidden w-full lg:block">{renderMonth(nextMonth)}</div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-line pt-3 text-sm">
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-muted">รับ</span>
          <strong>{start ? thaiShortDate(start) : "—"}</strong>
          <span className="text-muted">→</span>
          <span className="text-[12px] text-muted">คืน</span>
          <strong>{end ? thaiShortDate(end) : "—"}</strong>
          {start && end && (
            <span className="text-muted">
              · {rentalDays(start, end)} วัน
            </span>
          )}
        </div>
        {(start || end) && (
          <button
            type="button"
            onClick={picker.clear}
            className="vela-focus text-sm text-cherry underline"
          >
            ล้างวันที่
          </button>
        )}
      </div>
      <p className="mt-2 text-[12px] text-muted">
        × = ไม่ว่าง · ตัวสีจาง = เลือกไม่ได้
      </p>
    </div>
  );
}
