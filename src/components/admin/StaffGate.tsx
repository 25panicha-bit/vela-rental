import { requireStaff } from "@/lib/auth/staff";

// ห่อเนื้อหาของทุกหน้าแอดมิน: ไม่ใช่พนักงาน → ถูกส่งไปหน้าเข้าสู่ระบบ ก่อนเนื้อหาจะถูก render
// (ต้องอยู่ใน <Suspense> เพราะอ่าน cookie ตอน request)
export default async function StaffGate({ children }: { children: React.ReactNode }) {
  await requireStaff();
  return children;
}
