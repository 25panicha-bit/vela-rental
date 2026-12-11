import { LiffSessionBridge } from "@/components/line/LiffSessionBridge";
import { VelaHeading } from "@/components/vela/VelaChrome";
import { getLiffId } from "@/lib/line/customer-login";
import { safeLiffDestination } from "@/lib/line/liff";

export const metadata = { title: "เปิด VELA ผ่าน LINE", robots: { index: false, follow: false } };

export default async function LiffEntryPage({ params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const liffId = getLiffId();
  const destination = safeLiffDestination(`/${path.join("/")}`, "/shop");

  return (
    <section className="mx-auto w-full max-w-xl px-4 py-8">
      <VelaHeading script="welcome to vela" title="กำลังเปิดร้านผ่าน LINE" />
      {liffId ? (
        <LiffSessionBridge liffId={liffId} fallbackDestination={destination} />
      ) : (
        <div className="vela-card mt-6 rounded-sm px-5 py-8 text-center">
          <p className="vela-hand text-lg text-cherry">ทางเข้า LINE กำลังตั้งค่าอยู่ค่ะ</p>
          <a href={destination} className="mt-4 inline-block text-cherry underline">เข้าเว็บ VELA ก่อน</a>
        </div>
      )}
    </section>
  );
}
