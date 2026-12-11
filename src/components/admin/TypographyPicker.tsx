"use client";
import { useState } from "react";
import { fontChoices, fontFields, fontGroups, fontFamily, referenceFonts } from "@/lib/website/options";
import type { WebsiteDesign } from "@/lib/website/design";
const labels = { brandFont: "ชื่อร้านและป้าย", headingFont: "หัวเรื่องบรรทัดแรก", scriptFont: "หัวเรื่องตัวเขียน", bodyFont: "ข้อความภาษาไทยและเนื้อหา", handFont: "ข้อความลายมือ", typeFont: "ข้อความตัวเล็ก / ป้ายกำกับ" };
export default function TypographyPicker({ design, onChange }: {design: WebsiteDesign; onChange: (key: keyof WebsiteDesign, value: string) => void}) {
  const [target, setTarget] = useState<(typeof fontFields)[number]>("brandFont");
  const [search, setSearch] = useState("");
  return <section className="space-y-4" aria-labelledby="type-settings">
    <div><h2 id="type-settings" className="text-lg font-semibold">ลองฟอนต์</h2><p className="mt-1 text-xs text-muted">เลือกแยกแต่ละส่วนได้ ฟอนต์อังกฤษใช้ฟอนต์ไทยที่เลือกไว้เมื่อเจอตัวอักษรไทย</p></div>
    <div className="space-y-3">{fontFields.map(key => <label className="block text-sm" key={key}>{labels[key]}
      <select name={key} value={design[key]} onChange={e => {onChange(key,e.target.value);setTarget(key);}} className="mt-1 w-full rounded-lg border px-3 py-2">
        {fontChoices.filter(f=>key!=="bodyFont" || f.group==="thai").map(f=><option key={f.id} value={f.id}>{f.name} · {fontGroups[f.group]}</option>)}
      </select></label>)}</div>
    <details className="rounded-xl border border-line bg-white p-3" open>
      <summary className="cursor-pointer text-sm font-semibold">คลังฟอนต์ {fontChoices.length} แบบ</summary>
      <label className="mt-3 block text-xs">กดตัวอย่างเพื่อใช้กับ
        <select aria-label="ส่วนที่ต้องการลองฟอนต์" value={target} onChange={e=>setTarget(e.target.value as typeof target)} className="mt-1 w-full rounded border px-2 py-2 text-sm">{fontFields.map(k=><option value={k} key={k}>{labels[k]}</option>)}</select>
      </label>
      <input aria-label="ค้นหาฟอนต์" placeholder="ค้นหาชื่อฟอนต์…" value={search} onChange={e=>setSearch(e.target.value)} className="my-3 w-full rounded border px-3 py-2 text-sm" />
      <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
        {fontChoices.filter(f=>(target!=="bodyFont"||f.group==="thai")&&f.name.toLowerCase().includes(search.toLowerCase())).map(f=><button type="button" key={f.id} aria-pressed={design[target]===f.id} onClick={()=>onChange(target,f.id)} className={`block w-full rounded-lg border p-3 text-left ${design[target]===f.id?"border-cherry ring-1 ring-cherry":"border-line"}`}>
          <span className="block text-[11px] text-muted">{f.name} · {fontGroups[f.group]}{design[target]===f.id?" ✓":""}</span>
          <span className="mt-1 block text-2xl" style={{fontFamily:`${fontFamily(f.id)}, var(--font-choice-ibm), sans-serif`}}>Vela · ใส่สวย</span>
        </button>)}
      </div>
    </details>
    <details className="rounded-xl border border-line p-3"><summary className="cursor-pointer text-sm">ฟอนต์จากรูปที่ยังไม่มีไฟล์เว็บ</summary>
      <p className="my-2 text-xs text-muted">รูปตัวอย่างยังใช้แทนไฟล์ฟอนต์ไม่ได้ รายการนี้ยังเลือกใช้งานไม่ได้ ต้องเพิ่มไฟล์ที่อนุญาตให้ใช้บนเว็บก่อน</p>
      <div className="flex flex-wrap gap-1">{referenceFonts.map(name=><span className="rounded-full border border-line px-2 py-1 text-xs" key={name}>{name}</span>)}</div>
      <a href="https://typeheist.co/font/prickly-pear/" target="_blank" rel="noreferrer" className="mt-3 block text-xs underline">ดู Prickly Pear จากผู้สร้าง ↗</a>
    </details>
  </section>;
}
