"use client";

import { useMemo, useState } from "react";
import { addDays, addMonths, type IsoDate } from "@/lib/calendar/dates";
import { canEndOn, canStartOn, type RangeRules } from "@/lib/availability/rules";

export function monthDays(month: IsoDate): (IsoDate | null)[] {
  const first = `${month.slice(0, 7)}-01`;
  const offset = new Date(`${first}T00:00:00Z`).getUTCDay(); // สัปดาห์เริ่มวันอาทิตย์
  const cells: (IsoDate | null)[] = Array.from({ length: offset }, () => null);
  for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = addDays(d, 1)) cells.push(d);
  return cells;
}

// ตรรกะปฏิทินเลือกวันรับ–คืน ใช้ร่วมกันทุกหน้าตา (กฎเดียวกับฐานข้อมูล ผ่าน rules.ts — เซิร์ฟเวอร์ตรวจซ้ำทุกครั้ง)
export function useRangePicker({
  rules,
  lastSelectableDay,
  unavailableDays = [],
  start,
  end,
  onChange,
}: {
  rules: RangeRules;
  lastSelectableDay: IsoDate;
  unavailableDays?: IsoDate[];
  start?: IsoDate;
  end?: IsoDate;
  onChange: (start: IsoDate | undefined, end: IsoDate | undefined) => void;
}) {
  const unavailable = useMemo(() => new Set(unavailableDays), [unavailableDays]);
  const [month, setMonth] = useState<IsoDate>(`${(start ?? rules.today).slice(0, 7)}-01`);
  const firstMonth = `${rules.today.slice(0, 7)}-01`;
  const lastMonth = `${lastSelectableDay.slice(0, 7)}-01`;
  const choosingEnd = Boolean(start && !end);
  const nextMonth = addMonths(month, 1);

  function selectable(day: IsoDate) {
    if (day > lastSelectableDay) return false;
    if (choosingEnd && start && canEndOn(start, day, rules, unavailable)) return true;
    return canStartOn(day, rules, unavailable);
  }

  function pick(day: IsoDate) {
    if (choosingEnd && start && canEndOn(start, day, rules, unavailable)) {
      onChange(start, day);
    } else if (canStartOn(day, rules, unavailable)) {
      onChange(day, undefined);
    }
  }

  return {
    month,
    nextMonth,
    canPrev: month > firstMonth,
    hasNext: nextMonth <= lastMonth,
    prev: () => setMonth(addMonths(month, -1)),
    next: () => setMonth(addMonths(month, 1)),
    choosingEnd,
    isBusy: (day: IsoDate) => unavailable.has(day),
    selectable,
    pick,
    clear: () => onChange(undefined, undefined),
  };
}
