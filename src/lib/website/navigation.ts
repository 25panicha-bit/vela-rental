// เมนูหลักของหน้าร้าน — ภาษาไทยก่อน สั้น และเรียงตามสิ่งที่ลูกค้าทำบ่อย
export const storefrontLinks = [
  ['เช็กวันว่าง', '/find-by-date'],
  ['ชุดทั้งหมด', '/shop'],
  ['ไอเดียแต่งตัว', '/inspo'],
  ['วิธีเช่า', '/how-to-rent'],
  ['ค่าส่งแมส', '/shipping'],
] as const;

// แถบล่างจอบนมือถือ (กดด้วยนิ้วโป้งได้ทันที)
export const mobileTabs = [
  { label: 'หน้าแรก', href: '/', icon: 'home' },
  { label: 'เช็กวันว่าง', href: '/find-by-date', icon: 'calendar' },
  { label: 'ชุดทั้งหมด', href: '/shop', icon: 'hanger' },
  { label: 'การจองของฉัน', href: '/my-bookings', icon: 'user' },
] as const;

// หน้าที่มีแถบปุ่มจองติดล่างจอของตัวเองอยู่แล้ว → ซ่อนแถบเมนูล่าง
export function hidesMobileTabs(pathname: string) {
  return pathname.startsWith('/product/') || pathname.startsWith('/booking') || pathname.startsWith('/liff');
}
