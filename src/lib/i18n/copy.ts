import type {Lang} from './labels';

// ข้อความหน้าแรกที่เจ้าของร้านตั้งค่าได้ในหลังบ้าน
// ถ้ายังเป็นค่าภาษาอังกฤษเริ่มต้น และผู้ใช้เลือกไทย → แสดงคำแปลไทยให้แทน
const englishDefaults = {
  tagline: 'PROMOTION FREE SHIPPING ON 1000BATH+',
  title: 'Your next favorite fit is',
  subtitle: 'waiting.',
  description: 'Discover pieces for special occasions, weekend getaways, and days when you feel like trying something new. Pick your favorite, choose your dates, and make it yours for the moment.',
  primaryButton: 'Rent now',
  secondaryButton: 'Check available dates',
  footerNote: 'Your next favorite look starts here.',
} as const;

const thaiDefaults: Record<keyof typeof englishDefaults, string> = {
  tagline: 'โปรโมชัน ส่งฟรีเมื่อค่าเช่าครบ 1,000 บาท',
  title: 'ชุดที่ใช่สำหรับคุณ',
  subtitle: 'กำลังรอคุณอยู่',
  description: 'เลือกชุดสำหรับวันพิเศษ ทริปวันหยุด หรือวันที่อยากลองอะไรใหม่ เลือกชุดที่ชอบ เลือกวันที่ใช้ แล้วทำให้ช่วงเวลานั้นเป็นของคุณ',
  primaryButton: 'เช่าชุดเลย',
  secondaryButton: 'เช็กวันว่าง',
  footerNote: 'ลุคถัดไปที่คุณชอบเริ่มที่นี่',
};

export function designText(lang: Lang, design: Record<string, unknown>, key: keyof typeof englishDefaults): string {
  const value = typeof design[key] === 'string' ? (design[key] as string) : englishDefaults[key];
  if (lang === 'th' && value === englishDefaults[key]) return thaiDefaults[key];
  return value;
}
