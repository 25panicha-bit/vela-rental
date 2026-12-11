"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import DateRangePicker from "@/components/booking/DateRangePicker";
import CustomerIdentityReview from "@/components/admin/CustomerIdentityReview";
import { findAvailableForStaff } from "@/app/admin/(staff)/calendar/actions";
import {
  createBookingAction,
  createCustomerAction,
  findRecentBookingAction,
  previewBookingAction,
  searchCustomersAction,
} from "@/app/admin/(staff)/bookings/actions";
import { DELIVERY_OPTIONS, type DeliveryMethod } from "@/lib/availability/rules";
import type { AvailableProduct, TransitByMethod } from "@/lib/availability/service";
import type { BookingPreview, CreateResult, CustomerSummary } from "@/lib/bookings/admin-service";
import { thaiShortDate, type IsoDate } from "@/lib/calendar/dates";

const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;

const VERIFICATION_TEXT: Record<string, string> = {
  verified: "ยืนยันตัวตนแล้ว",
  pending: "รอตรวจบัตร",
  rejected: "บัตรไม่ผ่าน",
  revoked: "ถูกเพิกถอน",
  not_started: "ยังไม่ยืนยันตัวตน",
};

type Props = {
  today: IsoDate;
  lastSelectableDay: IsoDate;
  transit: TransitByMethod;
  canReviewIdentity: boolean;
  initial: { start?: IsoDate; end?: IsoDate; delivery: DeliveryMethod; productCodes: string[] };
};

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border p-4">
      <h2 className="mb-3 text-base font-semibold">
        {n}. {title}
      </h2>
      {children}
    </section>
  );
}

export default function NewBookingForm({ today, lastSelectableDay, transit, initial, canReviewIdentity }: Props) {
  // ---- 1. ลูกค้า ----
  const [customer, setCustomer] = useState<CustomerSummary>();
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<CustomerSummary[]>([]);
  const [adding, setAdding] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: "", phone: "", instagram: "", notes: "" });
  const [duplicates, setDuplicates] = useState<CustomerSummary[]>([]);
  const [customerError, setCustomerError] = useState("");

  // ---- 2–3. วิธีรับ + วัน ----
  const [delivery, setDelivery] = useState<DeliveryMethod>(initial.delivery);
  const [extraOut, setExtraOut] = useState<0 | 1>(0);
  const [extraBack, setExtraBack] = useState<0 | 1>(0);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);

  // ---- 4. ชุด ----
  // รายการชุดว่าง ผูกกับช่วงวัน/วิธีรับที่ใช้ค้นหา (เปลี่ยนแล้วผลเก่าไม่แสดง)
  const [availableFor, setAvailableFor] = useState<{ key: string; products: AvailableProduct[] }>();
  const [selected, setSelected] = useState<string[]>([]);
  const [wantedCodes] = useState(initial.productCodes);

  // ---- 5. ค่าส่ง / ส่วนลด ----
  const [deliveryFee, setDeliveryFee] = useState("");
  const [discount, setDiscount] = useState("");
  const [notes, setNotes] = useState("");

  // ---- 6–7. ตรวจยอด + บันทึก ----
  // ผลตรวจยอด ผูกกับข้อมูลชุดที่ใช้ตรวจ — แก้อะไรในฟอร์มแล้วต้องตรวจใหม่ก่อนบันทึก
  const [checked, setChecked] = useState<{ key: string; preview?: BookingPreview; errors: string[] }>();
  const [result, setResult] = useState<CreateResult>();
  const [lostResponse, setLostResponse] = useState<{ id: string; bookingNumber: string } | null | undefined>();
  const [pending, startTransition] = useTransition();

  const extraDays = delivery === "messenger" ? { out: extraOut, back: extraBack } : { out: 0 as const, back: 0 as const };
  const rules = {
    today,
    bufferDays: 0,
    outboundDays: transit[delivery].outboundDays + extraDays.out,
    returnTransitDays: transit[delivery].returnTransitDays + extraDays.back,
  };

  const draft = useMemo(
    () => ({
      customerId: customer?.id,
      delivery,
      start,
      end,
      productIds: selected,
      deliveryFee,
      discount,
      messengerOutboundDays: extraDays.out,
      messengerReturnDays: extraDays.back,
      notes,
    }),
    [customer, delivery, start, end, selected, deliveryFee, discount, extraDays.out, extraDays.back, notes],
  );

  const draftKey = JSON.stringify(draft);
  const preview = checked?.key === draftKey ? checked.preview : undefined;
  const errors = checked?.key === draftKey ? checked.errors : [];
  const searchKey = start && end ? `${start}|${end}|${delivery}` : "";
  const available = availableFor?.key === searchKey ? availableFor.products : undefined;

  // ค้นหาลูกค้า
  useEffect(() => {
    const t = setTimeout(() => {
      searchCustomersAction(query).then(setMatches).catch(() => setMatches([]));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  // เลือกวันครบ → ชุดที่ว่างตลอดช่วง (ฟังก์ชันเดียวกับหน้าหาชุดว่าง)
  useEffect(() => {
    if (!start || !end) return;
    let cancelled = false;
    const key = `${start}|${end}|${delivery}`;
    findAvailableForStaff(start, end, delivery).then((r) => {
      if (cancelled) return;
      if ("error" in r) {
        setAvailableFor({ key, products: [] });
        return;
      }
      setAvailableFor({ key, products: r.products });
      // ชุดที่ส่งมาจากปฏิทิน: เลือกให้ถ้ายังว่าง
      setSelected((prev) => {
        const keep = prev.filter((id) => r.products.some((p) => p.id === id));
        const fromUrl = r.products.filter((p) => wantedCodes.includes(p.product_code)).map((p) => p.id);
        return [...new Set([...keep, ...fromUrl])];
      });
    });
    return () => {
      cancelled = true;
    };
  }, [start, end, delivery, wantedCodes]);

  const missingWanted =
    available && wantedCodes.filter((code) => !available.some((p) => p.product_code === code));

  function addCustomer(allowDuplicate: boolean) {
    setCustomerError("");
    startTransition(async () => {
      const r = await createCustomerAction({ ...newCustomer, allowDuplicate });
      if ("customer" in r) {
        setCustomer(r.customer);
        setAdding(false);
        setDuplicates([]);
      } else if ("duplicates" in r) {
        setDuplicates(r.duplicates);
      } else {
        setCustomerError(r.error);
      }
    });
  }

  function runPreview() {
    startTransition(async () => {
      const r = await previewBookingAction(draft);
      setChecked("errors" in r ? { key: draftKey, errors: r.errors } : { key: draftKey, preview: r.preview, errors: [] });
    });
  }

  function save() {
    setLostResponse(undefined);
    startTransition(async () => {
      try {
        const r = await createBookingAction(draft);
        setResult(r);
      } catch {
        // ไม่ได้รับคำตอบ (เน็ตหลุด/หมดเวลา) — อาจบันทึกไปแล้ว: หาการจองเดิมก่อน ห้ามกดซ้ำทันที
        try {
          setLostResponse(await findRecentBookingAction(draft));
        } catch {
          setLostResponse(null);
        }
      }
    });
  }

  if (result?.ok) {
    return (
      <div role="status" className="rounded-lg border border-green-600 p-6 text-center">
        <p className="text-sm">บันทึกการจองแล้ว</p>
        <p className="mt-1 text-3xl font-semibold">{result.bookingNumber}</p>
        <p className="mt-2 text-sm">ยอดที่ต้องชำระ {baht(result.totalDue)} · สถานะ: รอชำระ</p>
        <p className="mt-1 text-xs opacity-70">
          ถ้าไม่บันทึกรับชำระหรือขยายเวลา ระบบจะยกเลิกอัตโนมัติเมื่อครบกำหนดชำระ (2 ชั่วโมง) ตามกฎร้าน
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-3 text-sm">
          <Link href={`/admin/bookings/${result.bookingId}`} className="rounded-full bg-black px-5 py-2 text-white">
            เปิดรายละเอียด / บันทึกรับชำระ
          </Link>
          <Link href={`/admin/calendar?view=week&date=${start}`} className="rounded-full border px-5 py-2">
            ดูในปฏิทิน
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Section n={1} title="ลูกค้า">
        {customer ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div>
              <div className="font-medium">{customer.name || customer.line_display_name}</div>
              <div className="opacity-70">
                {[customer.phone, customer.instagram && `IG @${customer.instagram}`].filter(Boolean).join(" · ")}
              </div>
              <div className="text-xs">
                {VERIFICATION_TEXT[customer.identity_verification_status] ?? customer.identity_verification_status}
                {customer.identity_verification_status === "verified" && " · มัดจำ ฿0"}
              </div>
            </div>
            <button type="button" onClick={() => setCustomer(undefined)} className="text-xs underline">
              เปลี่ยนลูกค้า
            </button>
            {canReviewIdentity && customer.identity_verification_status !== "pending" && (
              <CustomerIdentityReview
                key={customer.id}
                customerId={customer.id}
                verified={customer.identity_verification_status === "verified"}
                onVerified={() => {
                  setCustomer((current) => current?.id === customer.id
                    ? { ...current, identity_verification_status: "verified" }
                    : current);
                  setChecked(undefined);
                }}
              />
            )}
          </div>
        ) : adding ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["name", "ชื่อลูกค้า *"],
                ["phone", "เบอร์โทร"],
                ["instagram", "Instagram"],
                ["notes", "หมายเหตุ"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="flex flex-col gap-1 text-sm">
                {label}
                <input
                  value={newCustomer[k]}
                  onChange={(e) => {
                    setNewCustomer({ ...newCustomer, [k]: e.target.value });
                    setDuplicates([]);
                  }}
                  className="rounded border px-3 py-2 text-base"
                />
              </label>
            ))}
            <p className="text-xs opacity-60 sm:col-span-2">กรอกเบอร์หรือ IG อย่างน้อย 1 อย่าง · หลังเพิ่มลูกค้า ให้แอดมินบันทึกผลตรวจบัตรก่อนสร้างการจอง</p>
            {duplicates.length > 0 && (
              <div className="rounded border border-amber-400 bg-amber-50 p-3 text-sm sm:col-span-2">
                <p className="mb-2">พบลูกค้าที่เบอร์หรือ IG ตรงกัน — ใช้คนเดิมไหม?</p>
                {duplicates.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setCustomer(d);
                      setAdding(false);
                      setDuplicates([]);
                    }}
                    className="mr-2 mb-2 rounded border bg-white px-3 py-1"
                  >
                    ใช้ {d.name || d.line_display_name} ({d.phone || d.instagram})
                  </button>
                ))}
                <button type="button" onClick={() => addCustomer(true)} className="underline">
                  ไม่ใช่ เพิ่มเป็นลูกค้าใหม่
                </button>
              </div>
            )}
            {customerError && <p className="text-sm text-red-700 sm:col-span-2">{customerError}</p>}
            <div className="flex gap-2 sm:col-span-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => addCustomer(false)}
                className="rounded bg-black px-4 py-2 text-sm text-white disabled:opacity-40"
              >
                เพิ่มลูกค้า
              </button>
              <button type="button" onClick={() => setAdding(false)} className="rounded border px-4 py-2 text-sm">
                ยกเลิก
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ค้นหาชื่อ เบอร์ IG หรือชื่อ LINE"
                className="flex-1 rounded border px-3 py-2 text-base"
              />
              <button type="button" onClick={() => setAdding(true)} className="rounded border px-3 py-2 text-sm">
                + ลูกค้าใหม่
              </button>
            </div>
            <ul className="max-h-56 divide-y overflow-y-auto rounded border">
              {matches.length === 0 && <li className="px-3 py-2 text-sm opacity-60">ไม่พบลูกค้า — กด “+ ลูกค้าใหม่”</li>}
              {matches.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => setCustomer(m)} className="w-full px-3 py-2 text-left text-sm hover:bg-black/5">
                    {m.name || m.line_display_name}{" "}
                    <span className="opacity-60">
                      {[m.phone, m.instagram && `@${m.instagram}`].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section n={2} title="วิธีรับชุดและวันรับ–คืน">
        <div className="mb-3 flex flex-wrap gap-2">
          {DELIVERY_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => {
                setDelivery(o.value);
                setStart(undefined);
                setEnd(undefined);
              }}
              className={`rounded-full border px-4 py-2 text-sm ${delivery === o.value ? "bg-black text-white" : ""}`}
            >
              {o.label}
            </button>
          ))}
        </div>
        {delivery === "messenger" && (
          <div className="mb-3 rounded border bg-black/[0.02] p-3 text-sm">
            <p className="mb-2 font-medium">วันขนส่งเมสเซนเจอร์ (ค่าเริ่มต้น 0 วัน = ส่ง–รับคืนในวันเดียวกัน)</p>
            <label className="mr-4 inline-flex items-center gap-2">
              <input type="checkbox" checked={extraOut === 1} onChange={(e) => setExtraOut(e.target.checked ? 1 : 0)} />
              ส่งล่วงหน้า 1 วัน
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={extraBack === 1} onChange={(e) => setExtraBack(e.target.checked ? 1 : 0)} />
              รับคืนช้า 1 วัน
            </label>
            <p className="mt-2 text-xs opacity-70">
              วันรับ–คืนและราคาเช่าไม่เปลี่ยน แต่ชุดจะถูกกันเพิ่ม
              {extraOut ? " 1 วันก่อนวันรับ" : ""}
              {extraOut && extraBack ? " และ" : ""}
              {extraBack ? " 1 วันหลังวันคืน (ก่อนเริ่มนับวันทำความสะอาด)" : ""}
              {!extraOut && !extraBack ? " — ตอนนี้ไม่ได้กันเพิ่ม" : ""} ระบบจะตรวจความว่างตามช่วงที่กว้างขึ้นนี้
            </p>
          </div>
        )}
        <DateRangePicker
          rules={rules}
          lastSelectableDay={lastSelectableDay}
          start={start}
          end={end}
          onChange={(s, e) => {
            setStart(s);
            setEnd(e);
          }}
        />
      </Section>

      <Section n={3} title="เลือกชุด (เลือกได้หลายชุด)">
        {!start || !end ? (
          <p className="text-sm opacity-60">เลือกวันรับและวันคืนก่อน</p>
        ) : !available ? (
          <p className="text-sm opacity-60">กำลังค้นหาชุดที่ว่าง…</p>
        ) : (
          <>
            {missingWanted && missingWanted.length > 0 && (
              <p className="mb-2 text-sm text-red-700">ไม่ว่างในช่วงนี้: {missingWanted.join(", ")}</p>
            )}
            <p className="mb-2 text-xs opacity-60">
              ว่างตลอด {thaiShortDate(start)} – {thaiShortDate(end)}: {available.length} ชุด · เลือกแล้ว {selected.length}
            </p>
            <ul className="grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2">
              {available.map((p) => {
                const on = selected.includes(p.id);
                return (
                  <li key={p.id}>
                    <label className={`flex cursor-pointer items-center gap-3 rounded border p-2 text-sm ${on ? "border-black bg-black/5" : ""}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => setSelected(on ? selected.filter((x) => x !== p.id) : [...selected, p.id])}
                      />
                      <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded bg-black/[0.03]">
                        {p.main_image_url && (
                          <Image src={p.main_image_url} alt={p.product_name} fill sizes="48px" className="object-contain" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate">
                          <span className="font-mono font-semibold">{p.product_code}</span> · {p.product_name}
                        </span>
                        <span className="text-xs opacity-70">
                          ไซซ์ {p.size || "—"} · {baht(p.rental_price)}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Section>

      <Section n={4} title="ค่าส่ง ส่วนลด และหมายเหตุ">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm">
            ค่าส่ง (บาท)
            <input value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value)} inputMode="decimal" placeholder="0" className="rounded border px-3 py-2 text-base" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            ส่วนลดค่าเช่า (บาท)
            <input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" placeholder="0" className="rounded border px-3 py-2 text-base" />
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-3">
            หมายเหตุ
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded border px-3 py-2 text-base" />
          </label>
        </div>
        <p className="mt-2 text-xs opacity-60">ระบบยังไม่มีตารางค่าส่ง จึงให้กรอกเองตามที่ตกลงกับลูกค้า</p>
      </Section>

      <Section n={5} title="ตรวจยอดและยืนยัน">
        <button
          type="button"
          onClick={runPreview}
          disabled={pending}
          className="rounded-full border px-5 py-2 text-sm disabled:opacity-40"
        >
          {pending && !preview ? "กำลังตรวจ…" : "ตรวจยอดและความว่าง"}
        </button>
        {errors.length > 0 && (
          <ul role="alert" className="mt-3 list-disc pl-5 text-sm text-red-700">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        {preview && (
          <div className="mt-4 flex flex-col gap-3">
            <ul className="divide-y border-y text-sm">
              {preview.lines.map((l) => (
                <li key={l.productId} className="flex justify-between gap-2 py-2">
                  <span>
                    <span className="font-mono font-semibold">{l.code}</span> · {l.name}
                    {l.problem && <span className="block text-xs text-red-700">{l.problem}</span>}
                  </span>
                  <span>{l.price === null ? "—" : baht(l.price)}</span>
                </li>
              ))}
            </ul>
            <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
              <dt>
                ค่าเช่า ({preview.days} วัน · {preview.lines.length} ชุด)
              </dt>
              <dd className="text-right">{baht(preview.rentalFee)}</dd>
              <dt>ส่วนลดค่าเช่า</dt>
              <dd className="text-right">−{baht(preview.discount)}</dd>
              <dt>ค่าส่ง</dt>
              <dd className="text-right">{baht(preview.deliveryFee)}</dd>
              <dt>
                มัดจำ (คืนได้)
                <span className="block text-xs opacity-60">{preview.depositRule}</span>
              </dt>
              <dd className="text-right">{baht(preview.deposit)}</dd>
              <dt className="border-t pt-1 font-semibold">ยอดที่ต้องชำระ</dt>
              <dd className="border-t pt-1 text-right text-lg font-semibold">{baht(preview.totalDue)}</dd>
            </dl>
            <p className="text-xs opacity-60">
              กันชุด: ขนส่งขาไป {preview.transit.outboundDays} วัน · ขากลับ {preview.transit.returnTransitDays} วัน + วันทำความสะอาดของแต่ละชุด
            </p>
            {preview.blocking.length > 0 ? (
              <ul role="alert" className="list-disc pl-5 text-sm text-red-700">
                {preview.blocking.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            ) : (
              <button
                type="button"
                onClick={save}
                disabled={pending}
                className="rounded-full bg-black px-6 py-3 text-sm font-medium text-white disabled:opacity-40"
              >
                {pending ? "กำลังบันทึก… (อย่าปิดหน้านี้)" : `ยืนยันบันทึกการจอง · ${baht(preview.totalDue)}`}
              </button>
            )}
          </div>
        )}
        {result && !result.ok && (
          <div role="alert" className="mt-3 rounded border border-red-300 p-3 text-sm text-red-700">
            {result.message}
            {result.existing && (
              <p className="mt-2 text-black">
                พบการจองที่คุณเพิ่งบันทึกด้วยข้อมูลเดียวกัน:{" "}
                <Link href={`/admin/bookings/${result.existing.id}`} className="font-semibold underline">
                  {result.existing.bookingNumber}
                </Link>{" "}
                — ไม่ต้องบันทึกซ้ำ
              </p>
            )}
          </div>
        )}
        {lostResponse !== undefined && (
          <div role="alert" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm">
            ไม่ได้รับคำตอบจากเซิร์ฟเวอร์ (อาจบันทึกไปแล้ว)
            {lostResponse ? (
              <p className="mt-1">
                พบการจองนี้แล้ว:{" "}
                <Link href={`/admin/bookings/${lostResponse.id}`} className="font-semibold underline">
                  {lostResponse.bookingNumber}
                </Link>{" "}
                — ไม่ต้องบันทึกซ้ำ
              </p>
            ) : (
              <p className="mt-1">ตรวจแล้วยังไม่พบการจองนี้ในระบบ กดบันทึกอีกครั้งได้ (ถ้าซ้ำ ระบบจะปฏิเสธเพราะชุดถูกกันไปแล้ว)</p>
            )}
          </div>
        )}
      </Section>
    </div>
  );
}
