import { Suspense } from "react";
import { connection } from "next/server";
import { VelaHeading } from "@/components/vela/VelaChrome";
import { previewLink } from "@/lib/customer/service";
import { LINE_OA_ADD_URL } from "@/lib/line/public";

export const metadata = { title: "ผูกบัญชี LINE", robots: { index: false, follow: false } };

// หน้าเปิดลิงก์ที่ร้านส่งให้: แสดงเฉพาะชื่อแบบปิดบางส่วน แล้วให้ล็อกอิน LINE ก่อนผูก
export default function LinkPage({ searchParams }: PageProps<"/link">) {
  return (
    <section className="mx-auto w-full max-w-md px-4 py-8">
      <VelaHeading script="link your LINE" title="ผูกบัญชี LINE กับการจอง" />
      <Suspense fallback={<p className="vela-hand mt-6 text-muted">กำลังตรวจลิงก์…</p>}>
        <LinkStatus searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function LinkStatus({ searchParams }: Pick<PageProps<"/link">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  const preview = await previewLink(token);

  if (preview.status !== "valid") {
    const text = {
      used: "ลิงก์นี้ถูกใช้ไปแล้ว",
      expired: "ลิงก์นี้หมดอายุแล้ว",
      invalid: "ลิงก์นี้ใช้ไม่ได้",
      unavailable: "ระบบผูกบัญชียังไม่เปิดใช้งาน",
    }[preview.status];
    return (
      <div className="vela-card mt-6 rounded-sm px-5 py-6">
        <p className="vela-hand text-xl text-cherry">{text}</p>
        <p className="mt-2 text-sm text-muted">กรุณาขอลิงก์ใหม่จากร้านทาง LINE</p>
        <a href={LINE_OA_ADD_URL} target="_blank" rel="noopener noreferrer" className="vela-focus mt-4 inline-block text-cherry underline">
          ทัก Vela ทาง LINE →
        </a>
      </div>
    );
  }
  return (
    <div className="vela-card vela-lined relative mt-6 rounded-sm py-6 pl-10 pr-5">
      <p className="leading-7">
        ร้านส่งลิงก์นี้ให้เพื่อผูกการจองของคุณ{preview.maskedName ? ` (ชื่อ ${preview.maskedName})` : ""} กับบัญชี LINE
        ของคุณ เพื่อดูการจองและรับแจ้งเตือน
      </p>
      <p className="mt-2 text-sm text-muted">ลิงก์ใช้ได้ครั้งเดียว — หากไม่ใช่การจองของคุณ อย่ากดต่อ</p>
      <a
        href={`/auth/line/start?link=${token}`}
        className="vela-focus mt-5 block rounded-full bg-[#06c755] px-6 py-3 text-center font-medium text-white"
      >
        เข้าสู่ระบบด้วย LINE
      </a>
    </div>
  );
}
