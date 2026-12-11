import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/staff";
import { getWebsiteDesign } from "@/lib/website/store";
import WebsiteEditor from "@/components/admin/WebsiteEditor";
export default function WebsitePage() {
  return <Suspense fallback={<p className="p-8">กำลังเปิดหน้าแต่งเว็บ…</p>}><EditorPage /></Suspense>;
}
async function EditorPage() {
  await requireAdmin();
  return <WebsiteEditor initial={await getWebsiteDesign()} />;
}
