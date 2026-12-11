"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { withDates } from "./booking-links";
import { quoteForProduct, type QuoteResult } from "@/app/(customer)/actions";
import type { DeliveryMethod } from "@/lib/availability/rules";
import type { IsoDate } from "@/lib/calendar/dates";

// สถานะการเลือกชุด/วัน/วิธีรับ + ราคาจากเซิร์ฟเวอร์ — ใช้ร่วมกันทุกหน้าตาของหน้าสินค้า
// ราคาและความว่างมาจากเซิร์ฟเวอร์เสมอ (ไม่คำนวณบนหน้าจอ)
export function useProductQuote({
  productCode,
  initial,
  initialQuote,
  pagePath,
}: {
  productCode: string;
  initial: { start?: IsoDate; end?: IsoDate; delivery: DeliveryMethod };
  initialQuote?: QuoteResult;
  pagePath: string; // URL ของหน้านี้ (เก็บวันที่เลือกไว้ใน URL)
}) {
  const [delivery, setDeliveryState] = useState<DeliveryMethod>(initial.delivery);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [quote, setQuote] = useState<QuoteResult | undefined>(initialQuote);
  const [pending, startTransition] = useTransition();

  // เลือกวันครบ → ถามเซิร์ฟเวอร์ (ตรวจความว่างซ้ำ + ราคา) ทุกครั้ง
  // ข้ามได้ถ้าเป็นช่วงเดิมที่เซิร์ฟเวอร์ตรวจมาให้แล้วตอนโหลดหน้า
  const serverChecked = useRef(initialQuote ? `${initial.start}|${initial.end}|${initial.delivery}` : "");
  useEffect(() => {
    if (!start || !end) return;
    if (serverChecked.current === `${start}|${end}|${delivery}`) return;
    serverChecked.current = "";
    let cancelled = false;
    startTransition(async () => {
      const result = await quoteForProduct(productCode, start, end, delivery);
      if (!cancelled) setQuote(result);
    });
    return () => {
      cancelled = true;
    };
  }, [productCode, start, end, delivery]);

  // URL ตามวันที่เลือก (แชร์/รีเฟรชแล้วได้วันเดิม)
  useEffect(() => {
    window.history.replaceState(null, "", withDates(pagePath, start, end, delivery));
  }, [pagePath, start, end, delivery]);

  return {
    delivery,
    start,
    end,
    quote: start && end ? quote : undefined,
    pending,
    setDelivery: (d: DeliveryMethod) => {
      setDeliveryState(d);
      setQuote(undefined);
    },
    setRange: (s: IsoDate | undefined, e: IsoDate | undefined) => {
      setStart(s);
      setEnd(e);
      setQuote(undefined);
    },
    // ไปหน้าจองเดิม (ขั้นตอนจอง/สิทธิ์/การชำระเงินไม่เปลี่ยน)
    bookingHref:
      start && end
        ? `/booking?product=${encodeURIComponent(productCode)}&start=${start}&end=${end}&delivery=${delivery}`
        : undefined,
  };
}
