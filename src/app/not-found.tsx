import Link from "next/link";

export default function NotFound() {
  return (
    <main className="vela flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
      <p className="vela-script text-6xl text-chambray-deep">oops!</p>
      <h1 className="vela-display mt-2 text-2xl italic">ไม่พบหน้านี้</h1>
      <p className="vela-hand mt-2 text-muted">ชุดหรือหน้านี้อาจถูกย้ายไปแล้ว</p>
      <Link
        href="/shop"
        className="vela-focus mt-6 rounded-full bg-cherry px-6 py-3 font-medium text-paper shadow-[0_4px_0_var(--cherry-deep)]"
      >
        กลับไปดูชุดทั้งหมด
      </Link>
    </main>
  );
}
