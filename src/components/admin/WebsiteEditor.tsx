"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { defaults, designStyle, textFields, type WebsiteDesign } from "@/lib/website/design";
import { saveWebsite, type DesignSaveState } from "@/app/admin/(staff)/website/actions";
import TypographyPicker from "./TypographyPicker";
import { colorFields, palettes, patterns, referenceColors } from "@/lib/website/options";
import HomeHero from "@/components/vela/HomeHero";
import { VelaHeader, VelaFooter } from "@/components/vela/VelaChrome";

export default function WebsiteEditor({ initial }: { initial: WebsiteDesign }) {
  const [colorTarget, setColorTarget] = useState<(typeof colorFields)[number]>("accent");
  const [design, setDesign] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [imagePreview, setImagePreview] = useState("");
  const [imageError, setImageError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const [state, action, pending] = useActionState(async (previous: DesignSaveState, form: FormData) => {
    const result = await saveWebsite(previous, form);
    if (result.ok && result.design) {
      setSaved(result.design); setDesign(result.design); setDirty(false); setImagePreview("");
      if (fileInput.current) fileInput.current.value = "";
    }
    return result;
  }, {});
  useEffect(() => () => { if (imagePreview) URL.revokeObjectURL(imagePreview); }, [imagePreview]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function change(key: keyof WebsiteDesign, value: string) {
    setDesign(d => ({ ...d, [key]: value })); setDirty(true);
  }
  function restore(value: WebsiteDesign) {
    setDesign({ ...value }); setDirty(JSON.stringify(value) !== JSON.stringify(saved)); setImagePreview(""); setImageError("");
    if (fileInput.current) fileInput.current.value = "";
  }
  return <div className="mx-auto max-w-[1500px] px-4 py-7">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><p className="vela-hand text-cherry">your storefront, your style</p><h1 className="text-3xl font-semibold">แต่งหน้าเว็บ</h1>
        <p className="mt-2 text-sm text-muted">ลองฟอนต์ ชุดสี ลายพื้นหลัง และรูปหน้าแรก ดูตัวอย่างทางขวา แล้วกดบันทึกเมื่อพร้อม</p></div>
      <Link href="/" target="_blank" className="rounded-full border border-line-strong bg-paper px-4 py-2 text-sm">เปิดเว็บ ↗</Link>
    </div>
    <div className="grid items-start gap-6 xl:grid-cols-[380px_1fr]">
      <form action={action} className="rounded-2xl border border-line bg-paper p-5 shadow-sm">
        <fieldset disabled={pending} className="space-y-6 disabled:opacity-70">
          <input type="hidden" name="heroImage" value={design.heroImage} />
          <TypographyPicker design={design} onChange={change} />
          <section className="space-y-3"><h2 className="text-lg font-semibold">ชุดสีจากรูปของคุณ</h2>
            <p className="text-xs text-muted">กดชุดสีเพื่อดูตัวอย่างก่อน จะยังไม่เผยแพร่จนกดบันทึก</p>
            <div className="space-y-2">{palettes.map(p=><button key={p.name} type="button" onClick={()=>{
              setDesign(d=>({...d,...Object.fromEntries(colorFields.map((k,i)=>[k,p.colors[i]]))}));setDirty(true);
            }} className="block w-full rounded-xl border border-line bg-white p-3 text-left">
              <span className="text-xs font-medium">{p.name}</span><span className="mt-2 flex overflow-hidden rounded-md">{p.swatches.map(c=><span key={c} className="h-7 flex-1" style={{backgroundColor:c}} title={c} />)}</span>
            </button>)}</div>
            <label className="block text-xs">ใช้สีเดี่ยวกับ<select aria-label="ส่วนที่ต้องการเปลี่ยนสี" className="mt-1 block w-full rounded border px-2 py-2 text-sm" value={colorTarget} onChange={e=>setColorTarget(e.target.value as typeof colorTarget)}>
              {([["accent","สีปุ่ม"],["header","สีหัวเว็บ"],["background","พื้นหลัง"],["paper","กระดาษ / การ์ด"],["ink","ตัวอักษร"],["detail","ลาย / สีเสริม"]] as const).map(([k,n])=><option key={k} value={k}>{n}</option>)}
            </select></label>
            <div className="flex flex-wrap gap-2">{referenceColors.map(c=><button type="button" key={c} aria-label={`เลือกสี ${c}`} title={c} onClick={()=>change(colorTarget,c)} style={{backgroundColor:c}} className="h-9 w-9 rounded-full border-2 border-white shadow-sm outline-1 outline-line" />)}</div>
          </section>
          <section><h2 className="mb-3 text-lg font-semibold">ข้อความบนเว็บ</h2><div className="space-y-3">
            {textFields.map(([key, label, max]) => <label key={key} className="block text-sm font-medium">{label}
              <textarea name={key} value={design[key]} required maxLength={max} rows={key === "description" ? 4 : key === "cardTitle" ? 2 : 1}
                onChange={e => change(key, e.target.value)} className="mt-1 block w-full rounded-lg border border-line-strong bg-white px-3 py-2 font-normal focus:outline-2 focus:outline-chambray" />
            </label>)}
          </div></section>
          <section><h2 className="mb-3 text-lg font-semibold">สีของร้าน</h2><div className="space-y-3">
            {([["accent", "สีปุ่มและจุดเด่น"], ["header", "สีหัวเว็บและป้าย"], ["background", "สีพื้นหลัง"], ["paper", "สีกระดาษและการ์ด"], ["ink", "สีตัวอักษร"], ["detail", "สีลายและสีเสริม"]] as const).map(([key,label]) =>
              <label className="flex items-center justify-between gap-3 text-sm" key={key}>{label}<span className="flex items-center gap-2"><span className="text-xs text-muted">{design[key]}</span>
                <input aria-label={label} type="color" name={key} value={design[key]} onChange={e => change(key,e.target.value)} className="h-10 w-12 cursor-pointer rounded border border-line" /></span></label>)}
          </div></section>
          <section><label className="block text-lg font-semibold">ลายพื้นหลัง
            <select name="pattern" value={design.pattern} onChange={e=>change("pattern",e.target.value)} className="mt-2 block w-full rounded-lg border px-3 py-2 text-sm font-normal">{patterns.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </label><p className="mt-2 text-xs text-muted">สีลายใช้ช่อง “สีลายและสีเสริม”</p></section>
          <section><h2 className="text-lg font-semibold">รูปหน้าแรก</h2><p className="mb-3 mt-1 text-xs text-muted">JPG, PNG หรือ WebP ไม่เกิน 1 MB</p>
            <input ref={fileInput} type="file" name="image" accept="image/jpeg,image/png,image/webp" aria-label="เลือกรูปหน้าแรก" className="block w-full text-sm"
              onChange={e => {
                const file = e.target.files?.[0]; setImageError("");
                if (!file) { setImagePreview(""); return; }
                if (file.size > 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(file.type)) {
                  setImageError("เลือกรูป JPG, PNG หรือ WebP ไม่เกิน 1 MB"); e.target.value=""; setImagePreview(""); return;
                }
                setImagePreview(URL.createObjectURL(file)); setDirty(true);
              }} />
            {(design.heroImage || imagePreview) && <button type="button" className="mt-3 text-sm text-cherry underline" onClick={() => {
              change("heroImage", ""); setImagePreview(""); if(fileInput.current) fileInput.current.value="";
            }}>ใช้ป้ายชื่อร้านแทนรูป</button>}
            {imageError && <p role="alert" className="mt-2 text-sm text-cherry">{imageError}</p>}
          </section>
          <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-4 text-xs text-muted">
            <button type="button" className="underline" onClick={() => restore(saved)}>ย้อนกลับค่าที่บันทึกไว้</button>
            <button type="button" className="underline" onClick={() => restore(defaults)}>ใช้ดีไซน์เริ่มต้น</button>
          </div>
        </fieldset>
        <div className="sticky bottom-0 -mx-5 -mb-5 mt-5 rounded-b-2xl border-t border-line bg-paper p-5">
          <p className="mb-2 text-xs text-muted">{dirty ? "มีการแก้ไขที่ยังไม่เผยแพร่" : "กำลังแสดงค่าที่บันทึกไว้"}</p>
          <button disabled={pending || !dirty || !!imageError} className="w-full rounded-full bg-cherry px-4 py-3 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
            {pending ? "กำลังบันทึก…" : "บันทึกและเผยแพร่"}
          </button>
          <p role="status" aria-live="polite" className={`mt-2 text-sm ${state.ok ? "text-green-800" : "text-cherry"}`}>{state.message}</p>
        </div>
      </form>
      <section className="xl:sticky xl:top-4" aria-label="ตัวอย่างหน้าเว็บ">
        <div className="mb-3 flex items-center justify-between text-sm"><h2 className="font-semibold">ตัวอย่างสด</h2><span className="rounded-full bg-white px-3 py-1 text-xs text-muted">ยังไม่เปลี่ยนเว็บจนกดบันทึก</span></div>
        <div className="vela wix-storefront overflow-hidden rounded-2xl border border-line shadow-sm" style={designStyle(design)}>
          <div inert><VelaHeader design={design} /><HomeHero design={{ ...design, heroImage: imagePreview || design.heroImage }} /><VelaFooter design={design} /></div>
        </div>
      </section>
    </div>
  </div>;
}
