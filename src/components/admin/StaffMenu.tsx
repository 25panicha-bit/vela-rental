import { signOut } from "@/app/admin/actions";
import { getStaffSession } from "@/lib/auth/staff";

// ชื่อพนักงานที่ล็อกอินอยู่ + ปุ่มออกจากระบบ (แสดงเท่านั้น การตรวจสิทธิ์อยู่ที่ StaffGate)
export default async function StaffMenu() {
  const session = await getStaffSession();
  if (session.status !== "staff") {
    return null;
  }
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="opacity-90">
        {session.staff.displayName}{" "}
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">
          {session.staff.role === "admin" ? "แอดมิน" : "พนักงาน"}
        </span>
      </span>
      <form action={signOut}>
        <button type="submit" className="rounded-full px-2 py-1 underline hover:bg-white/15">
          ออกจากระบบ
        </button>
      </form>
    </div>
  );
}
