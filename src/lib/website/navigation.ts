// เมนูหลักของหน้าร้าน — [ภาษาไทย, English, path]
export const storefrontLinks = [
  ['เช็กวันว่าง', 'Check availability', '/find-by-date'],
  ['ชุดทั้งหมด', 'All outfits', '/shop'],
  ['ไอเดียแต่งตัว', 'Outfit ideas', '/inspo'],
  ['วิธีเช่า', 'How to rent', '/how-to-rent'],
  ['ค่าส่งแมส', 'Shipping', '/shipping'],
] as const;

// แถบล่างจอบนมือถือ (กดด้วยนิ้วโป้งได้ทันที) — label: [ภาษาไทย, English]
export const mobileTabs = [
  { label: ['หน้าแรก', 'Home'], href: '/', icon: 'home' },
  { label: ['เช็กวันว่าง', 'Dates'], href: '/find-by-date', icon: 'calendar' },
  { label: ['ชุดทั้งหมด', 'Outfits'], href: '/shop', icon: 'hanger' },
  { label: ['การจองของฉัน', 'Bookings'], href: '/my-bookings', icon: 'user' },
] as const;

// หน้าที่มีแถบปุ่มจองติดล่างจอของตัวเองอยู่แล้ว → ซ่อนแถบเมนูล่าง
export function hidesMobileTabs(pathname: string) {
  return pathname.startsWith('/product/') || pathname.startsWith('/booking') || pathname.startsWith('/liff');
}
