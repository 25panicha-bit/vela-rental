import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import LinkConfirmForm from "@/components/vela/LinkConfirmForm";
import { VelaHeading } from "@/components/vela/VelaChrome";
import { previewLink } from "@/lib/customer/service";
import { verifySignedValue } from "@/lib/customer/signed";
import { PENDING_LINK_COOKIE, sessionSecret, type PendingLink } from "@/lib/customer/session";

export const metadata = { title: "ยืนยันการผูกบัญชี", robots: { index: false, follow: false } };

export default function LinkConfirmPage() {
  return (
    <section className="mx-auto w-full max-w-md px-4 py-8">
      <VelaHeading script="almost there" title="ยืนยันการผูกบัญชี" />
      <Suspense fallback={<p className="vela-hand mt-6 text-muted">กำลังโหลด…</p>}>
        <Confirm />
      </Suspense>
    </section>
  );
}

async function Confirm() {
  await connection();
  const secret = sessionSecret();
  const pending = secret ? verifySignedValue<PendingLink>((await cookies()).get(PENDING_LINK_COOKIE)?.value, secret) : null;
  if (!pending) {
    return <p className="vela-card vela-hand mt-6 rounded-sm px-5 py-6 text-lg text-cherry">หมดเวลายืนยันแล้ว กรุณาเปิดลิงก์จากร้านอีกครั้ง</p>;
  }
  const preview = await previewLink(pending.link);
  if (preview.status !== "valid") {
    return <p className="vela-card vela-hand mt-6 rounded-sm px-5 py-6 text-lg text-cherry">ลิงก์นี้ใช้ไม่ได้แล้ว กรุณาขอลิงก์ใหม่จากร้าน</p>;
  }
  return (
    <div className="vela-card mt-6 rounded-sm px-5 py-6">
      <p className="text-sm text-muted">บัญชี LINE ที่เข้าสู่ระบบ</p>
      <p className="vela-display text-xl italic">{pending.name || "บัญชี LINE ของคุณ"}</p>
      <p className="mt-3 text-sm leading-6">
        จะผูกกับการจอง{preview.maskedName ? `ของ ${preview.maskedName}` : "ที่ร้านส่งลิงก์มา"}
        {preview.needsPhoneCheck ? " — กรอกเลขท้ายเบอร์เพื่อยืนยันว่าเป็นเจ้าของ" : ""}
      </p>
      <LinkConfirmForm needsPhoneCheck={preview.needsPhoneCheck} />
    </div>
  );
}
