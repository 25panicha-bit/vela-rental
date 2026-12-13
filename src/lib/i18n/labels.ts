// ภาษาของหน้าร้าน: ไทย (ค่าเริ่มต้น) / อังกฤษ — ไฟล์นี้ใช้ได้ทั้งฝั่ง server และ client
export type Lang = 'th' | 'en';
export const LANG_COOKIE = 'vela_lang';
export const pick = <T,>(lang: Lang, th: T, en: T): T => (lang === 'en' ? en : th);
