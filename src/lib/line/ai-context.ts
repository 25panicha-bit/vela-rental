import type { AiCatalogProduct, AiChatMessage, AiDecision } from "./ai-admin";
import { formatLineMessage } from "./message-format";

export const MESSENGER_PICKUP_NAME = "Maxxi Prime Condo รัชดา–สุทธิสาร";
export const MESSENGER_PICKUP_MAP = "https://goo.gl/maps/kJnDNUSc4vrVn3Ea8";

export function messengerQuoteReply(text: string): AiDecision | null {
  const messenger = /แมส(?:เซนเจอร์)?|เมสเซนเจอร์|\bmessenger\b/i.test(text);
  const asksForQuote = /เช็[กค]|ราคา|ค่าส่ง|ค่าแมส|ค่ารถ|กี่บาท|เท่าไหร่|เท่าไร|ต้นทาง|จุดรับ|หมุด|ที่อยู่ร้าน|\b(?:quote|price|pickup|cost|fee)\b/i.test(text);
  const needsContext = /ค่าเช่า|ไซซ์|ไซส์|วันว่าง|ชุด(?:นี้)?ว่าง|สถานะ|ติดตาม|ถึงไหน|เลขพัสดุ|ส่งแล้ว|จ่ายแล้ว|เก็บเงิน|รับของแล้ว|ร้องเรียน/.test(text);
  if (!messenger || !asksForQuote || needsContext) return null;
  return {
    action: "reply",
    text: formatLineMessage(
      "จุดรับชุดสำหรับเช็กค่าแมส 🤍",
      [MESSENGER_PICKUP_NAME, MESSENGER_PICKUP_MAP],
      "ใส่หมุดนี้เป็นต้นทาง แล้วใส่ที่อยู่ของคุณเป็นปลายทางในแอปได้เลยค่ะ",
      "ถ้าอยากให้ร้านช่วยเช็ก ส่งเขตหรือหมุดปลายทางมาได้เลยนะคะ",
    ),
    reason: "Messenger pickup details",
  };
}

const nonIdentifyingWords = new Set(["top", "dress", "skirt", "jeans", "set", "shirt", "short", "shorts",
  "pants", "corset", "gown", "long", "mini", "tank", "blazer", "white", "black", "blue", "green",
  "pink", "cream", "red", "brown", "grey", "light", "lace", "vintage", "beach", "one", "shoulder"]);
const followupWords = new Set(["a", "and", "available", "cost", "day", "days", "for", "how", "is", "it", "much",
  "one", "please", "price", "rent", "rental", "size", "that", "the", "this", "what", "with"]);

function normalize(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function findProducts(question: string, products: AiCatalogProduct[]): AiCatalogProduct[] {
  const query = ` ${normalize(question)} `;
  const includes = (value: string) => value.length > 0 && query.includes(` ${value} `);
  const coded = products.filter((product) => includes(normalize(product.product_code)));
  if (coded.length) return coded.slice(0, 6);
  return products.map((product) => {
    const name = normalize(product.product_name);
    const brand = normalize(product.brand);
    const words = name.split(" ").filter((word) => word.length >= 3 && !nonIdentifyingWords.has(word));
    const score = includes(name) && (words.length || name.includes(" ")) ? 10
      : (includes(brand) && brand.length >= 3 ? 5 : 0) + words.filter(includes).length;
    return { product, score };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 6).map(({ product }) => product);
}

export function relevantProducts(currentText: string, recentMessages: AiChatMessage[], products: AiCatalogProduct[]) {
  const direct = findProducts(currentText, products);
  if (direct.length) return direct;
  if (/\b[a-z]{2,4}[- ]+[a-z]{2,4}[- ]+\d{2,}\b/i.test(currentText)) return [];
  if (normalize(currentText).split(" ").some((word) => /^[a-z]{3,}$/.test(word) && !followupWords.has(word))) return [];
  if (!/ราคา|กี่บาท|เท่าไหร่|เท่าไร|ไซซ์|ไซส์|ว่าง|ตัวเดิม|ตัวนี้|ชุดนี้|\d\s*วัน|price|size|available/i.test(currentText)) return [];
  for (const message of recentMessages.toReversed()) {
    if (message.role !== "user") continue;
    const matches = findProducts(message.text, products);
    if (matches.length) return matches;
  }
  return [];
}

export function handoffForStaff(reason: string): AiDecision {
  return {
    action: "handoff",
    text: formatLineMessage("รับเรื่องแล้วค่ะ 🤍", "แอดมินจะตรวจและตอบกลับทางแชทนี้นะคะ"),
    reason,
  };
}

export function reviewLineMessage(text: string | null): AiDecision | null {
  if (text === null) return {
    action: "handoff",
    text: formatLineMessage(
      "ได้รับรูปแล้วค่ะ 🤍",
      "แอดมินจะดูรูปให้ทางแชทนี้นะคะ",
      "ถ้าเป็นรูปชุดที่อยากเช่า ส่งวันรับและวันคืนมาได้เลยค่ะ",
    ),
    reason: "LINE photo requires staff review",
  };
  if (/(?:บัตรประชาชน|บัตร\s*ปชช\.?|\b\d[ -]?\d{4}[ -]?\d{5}[ -]?\d{2}[ -]?\d\b|สลิป|หลักฐานการ(?:โอน|ชำระ)|\b(?:id card|payment slip)\b)/i.test(text)) {
    return handoffForStaff("Identity or payment message requires staff review");
  }
  if (/(?:มัดจำ|เงินประกัน)/.test(text)) {
    return handoffForStaff("Deposit question requires staff review");
  }
  return null;
}
