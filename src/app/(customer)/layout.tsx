import "@/app/vela-ux.css";
import { Suspense } from "react";
import { IBM_Plex_Sans_Thai } from "next/font/google";
import { VelaFooter, VelaHeader } from "@/components/vela/VelaChrome";
import { getWebsiteDesign } from "@/lib/website/store";
import { designStyle } from "@/lib/website/design";
import { getLang } from "@/lib/i18n/server";
// ฟอนต์หลักของหน้าร้าน: เรียบ อ่านง่าย ทั้งไทยและอังกฤษ (แทนตัวเขียน/ลายมือ/พิมพ์ดีด)
const plex = IBM_Plex_Sans_Thai({ subsets: ["thai", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-pro", display: "swap" });

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<p className="p-8">กำลังเปิดร้าน…</p>}><CustomerShell>{children}</CustomerShell></Suspense>;
}
async function CustomerShell({ children }: { children: React.ReactNode }) {
  const [design, lang] = await Promise.all([getWebsiteDesign(), getLang()]);
  return <div lang={lang} className={`vela wix-storefront vela-pro ${plex.variable} flex min-h-full flex-1 flex-col`} style={designStyle(design)}>
    <VelaHeader design={design} lang={lang} /><main className="flex-1">{children}</main><VelaFooter design={design} lang={lang} />
  </div>;
}
