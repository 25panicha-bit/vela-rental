import "server-only";

// การตั้งค่า LINE (ฝั่งเซิร์ฟเวอร์เท่านั้น — ห้าม NEXT_PUBLIC_ และห้าม log ค่า)
//
// แยก 2 ช่องทางให้ชัด (ต้องอยู่ provider เดียวกัน เพื่อให้ userId ตรงกัน):
//   1) Messaging API channel ของ OA Velabkk → webhook + ส่งข้อความแจ้งลูกค้า
//   2) LINE Login channel → ลูกค้าล็อกอินเพื่อผูกบัญชี (ได้ userId จาก ID token ที่ตรวจแล้ว)
// ห้ามจับคู่ลูกค้าจากชื่อ LINE (display name) — ใช้ userId ที่ได้จากการล็อกอิน/ webhook ที่ตรวจลายเซ็นแล้วเท่านั้น

export type MessagingConfig = {
  channelSecret: string; // ใช้ตรวจลายเซ็น webhook
  accessToken: string; // ใช้เรียก Messaging API
  sendingEnabled: boolean; // ส่งข้อความจริงได้เฉพาะเมื่อเปิดสวิตช์นี้อย่างชัดเจน
};

export function getMessagingConfig(env: Record<string, string | undefined> = process.env): MessagingConfig | null {
  const channelSecret = env.LINE_MESSAGING_CHANNEL_SECRET?.trim();
  const accessToken = env.LINE_MESSAGING_CHANNEL_ACCESS_TOKEN?.trim();
  if (!channelSecret || !accessToken) return null;
  return { channelSecret, accessToken, sendingEnabled: env.LINE_MESSAGING_SENDING_ENABLED === "true" };
}

export type LineAiConfig = {
  apiKey: string;
  model: string;
  replyEnabled: boolean;
  testCodeHash?: string;
};

// ปิดโดยค่าเริ่มต้นเสมอ: ต้องมีทั้งคีย์ โมเดล และเปิดสวิตช์อย่างชัดเจนก่อน AI จะตอบลูกค้าจริง
export function getLineAiConfig(env: Record<string, string | undefined> = process.env): LineAiConfig | null {
  const apiKey = env.OPENAI_API_KEY?.trim();
  const model = env.LINE_AI_MODEL?.trim();
  if (!apiKey || !model) return null;
  const testCodeHash = env.LINE_AI_TEST_CODE_SHA256?.trim();
  return {
    apiKey,
    model,
    replyEnabled: env.LINE_AI_REPLY_ENABLED === "true",
    testCodeHash: /^[0-9a-f]{64}$/.test(testCodeHash ?? "") ? testCodeHash : undefined,
  };
}

export type LoginConfig = {
  channelId: string; // LINE Login channel (คนละ channel กับ Messaging API)
  channelSecret: string; // ใช้แลก code เป็น token ฝั่งเซิร์ฟเวอร์เท่านั้น
  redirectUri: string; // ต้องตรงกับ Callback URL ที่ลงทะเบียนใน LINE Developers Console
};

export function getLoginConfig(env: Record<string, string | undefined> = process.env): LoginConfig | null {
  const channelId = env.LINE_LOGIN_CHANNEL_ID?.trim();
  const channelSecret = env.LINE_LOGIN_CHANNEL_SECRET?.trim();
  const redirectUri = env.LINE_LOGIN_REDIRECT_URI?.trim();
  if (!channelId || !channelSecret || !redirectUri) return null;
  return { channelId, channelSecret, redirectUri };
}
