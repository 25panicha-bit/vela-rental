"use client";

import { useState, useTransition } from "react";
import { createCustomerLinkAction } from "@/app/admin/(staff)/bookings/actions";

// สถานะการผูก LINE ของลูกค้า + สร้างลิงก์ใช้ครั้งเดียวไปส่งให้ลูกค้าในแชต LINE
export default function CustomerLinePanel({ bookingId, linked, lineName }: { bookingId: string; linked: boolean; lineName: string | null }) {
  const [result, setResult] = useState<{ url?: string; expiresAt?: string; message?: string }>();
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  if (linked) {
    return (
      <section className="mt-8 rounded-xl border bg-paper p-4 text-sm">
        <h2 className="font-semibold">บัญชี LINE ของลูกค้า</h2>
        <p className="mt-1">ผูกแล้ว{lineName ? ` (${lineName})` : ""} — ลูกค้าดูการจองและรับแจ้งเตือนทาง LINE ได้</p>
      </section>
    );
  }
  return (
    <section className="mt-8 rounded-xl border bg-paper p-4 text-sm">
      <h2 className="font-semibold">บัญชี LINE ของลูกค้า</h2>
      <p className="mt-1 text-muted">
        ยังไม่ผูก — สร้างลิงก์ใช้ครั้งเดียว (หมดอายุใน 24 ชม.) แล้วส่งให้ลูกค้าในแชต LINE ของร้านเท่านั้น ลูกค้าต้องล็อกอิน LINE และยืนยัน (มีเบอร์ในระบบ = ต้องกรอกเลขท้าย 4 ตัว)
      </p>
      {result?.url ? (
        <div className="mt-3">
          <p className="text-xs text-muted">ลิงก์นี้แสดงครั้งเดียว · หมดอายุ {new Date(result.expiresAt!).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}</p>
          <div className="mt-1 flex gap-2">
            <input readOnly value={result.url} className="min-w-0 flex-1 rounded-lg border px-3 py-2 font-mono text-xs" onFocus={(e) => e.target.select()} />
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(result.url!);
                setCopied(true);
              }}
              className="rounded-full bg-black px-4 py-2 text-white"
            >
              {copied ? "คัดลอกแล้ว" : "คัดลอก"}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">สร้างลิงก์ใหม่ = ลิงก์ก่อนหน้าที่ยังไม่ใช้จะใช้ไม่ได้ทันที</p>
        </div>
      ) : (
        result?.message && <p className="mt-2 text-red-700">{result.message}</p>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setCopied(false);
            const r = await createCustomerLinkAction(bookingId);
            setResult(r.ok ? { url: r.url, expiresAt: r.expiresAt } : { message: r.message });
          })
        }
        className="mt-3 rounded-full border px-4 py-2 disabled:opacity-50"
      >
        {pending ? "กำลังสร้าง…" : result?.url ? "สร้างลิงก์ใหม่" : "สร้างลิงก์ผูก LINE"}
      </button>
    </section>
  );
}
