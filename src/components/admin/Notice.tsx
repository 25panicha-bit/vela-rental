// กล่องแจ้งเตือนสั้น ๆ ในหน้าหลังบ้าน (ใช้เมื่อข้อมูลยังโหลดไม่ได้ เช่น ตารางยังไม่ถูกสร้าง)
export default function Notice({ message }: { message: string }) {
  return <div className="ad-notice">{message}</div>;
}
