import type { CSSProperties } from "react";
import { colorFields, fontChoices, fontDefaults, fontFields, fontFamily, patterns, contrastingInk } from "./options";

export const DESIGN_SLUG = "website-design-wix-v1";
export const defaults = {
  brand: "Vela Wardrobe", tagline: "PROMOTION FREE SHIPPING ON 1000BATH+",
  eyebrow: "fashion rental · bangkok", title: "Your next favorite fit is", subtitle: "waiting.",
  description: "Discover pieces for special occasions, weekend getaways, and days when you feel like trying something new. Pick your favorite, choose your dates, and make it yours for the moment.",
  primaryButton: "Rent now", secondaryButton: "Check available dates",
  cardTitle: "VELA\nRENTAL", cardTagline: "RENT YOUR CLOSET", sticker: "Find your look. Make it your moment.",
  footerTitle: "VELA WARDROBE.", footerNote: "Your next favorite look starts here.",
  ...fontDefaults, brandFont:"onest", headingFont:"onest", scriptFont:"onest", bodyFont:"instrument", handFont:"instrument", typeFont:"instrument",
  pattern:"paper", paper:"#ffffff", ink:"#6a0610", detail:"#f3dede",
  accent:"#6a0610", header:"#311d1f", background:"#fffbed", heroImage:"",
};
export type WebsiteDesign = typeof defaults;
export const textFields = [
  ["brand", "ชื่อร้าน", 80], ["tagline", "ข้อความใต้ชื่อร้าน", 100],
  ["eyebrow", "ข้อความเหนือหัวเรื่อง", 120], ["title", "หัวเรื่องบรรทัดแรก", 100],
  ["subtitle", "หัวเรื่องบรรทัดที่สอง", 100], ["description", "คำแนะนำร้าน", 600],
  ["primaryButton", "ปุ่มดูชุด", 60], ["secondaryButton", "ปุ่มเลือกวัน", 60],
  ["cardTitle", "ชื่อบนป้ายหน้าแรก", 100], ["cardTagline", "ข้อความบนป้าย", 100],
  ["sticker", "ข้อความป้ายเล็ก", 100], ["footerTitle", "หัวข้อท้ายเว็บ", 100],
  ["footerNote", "ข้อความท้ายเว็บ", 160],
] as const;
export function parseDesign(value: unknown): WebsiteDesign {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const result = { ...defaults };
  for (const [key,,max] of textFields) {
    if (typeof source[key] === "string" && source[key].trim() && source[key].length <= max) result[key] = source[key].trim();
  }
  for (const key of colorFields) {
    if (typeof source[key] === "string" && /^#[0-9a-f]{6}$/i.test(source[key])) result[key] = source[key];
  }
  for (const key of fontFields) {
    if (typeof source[key] === "string" && fontChoices.some(f => f.id === source[key])) result[key] = source[key];
  }
  if (typeof source.pattern === "string" && patterns.some(p => p.id === source.pattern)) result.pattern = source.pattern;
  if (typeof source.heroImage === "string" && source.heroImage.length <= 2000) {
    try { const u = new URL(source.heroImage); if (u.protocol === "https:") result.heroImage = u.href; } catch {}
  }
  return result;
}
export function designStyle(d: WebsiteDesign): CSSProperties {
  const style = {
    "--cherry": d.accent, "--cherry-deep": d.accent, "--chambray": d.header,
    "--cream": d.background, "--paper": d.paper, "--ink": d.ink, "--blush": d.detail,
    "--chambray-deep": d.header === "#7f9dc4" && d.ink === "#2f2a26" ? "#5f7fa9" : d.ink, "--sky": d.detail === "#f5d6dc" ? "#d3e3f1" : d.detail, "--pink": d.detail,
    "--muted": d.ink === "#2f2a26" ? "#74685e" : d.ink, "--on-accent": contrastingInk(d.accent), "--on-header": contrastingInk(d.header),
    "--font-vela-body": fontFamily(d.bodyFont), "--font-vela-display": fontFamily(d.headingFont),
    "--font-vela-script": fontFamily(d.scriptFont), "--font-vela-brand": fontFamily(d.brandFont),
    "--font-vela-hand": fontFamily(d.handFont), "--font-vela-type": fontFamily(d.typeFont),
    fontFamily: `${fontFamily(d.bodyFont)}, var(--font-choice-ibm), sans-serif`,
  } as CSSProperties;
  const stripe = d.detail;
  if (d.pattern === "fine-stripes" || d.pattern === "wide-stripes") {
    const width = d.pattern === "fine-stripes" ? 3 : 14;
    style.backgroundImage = `repeating-linear-gradient(90deg, ${stripe} 0 ${width}px, ${d.background} ${width}px ${width*3}px)`;
  } else if (d.pattern === "gingham") {
    style.backgroundImage = `linear-gradient(90deg, ${stripe}66 50%, transparent 50%),linear-gradient(${stripe}66 50%,transparent 50%)`; style.backgroundSize="24px 24px";
  } else if (d.pattern === "dots") {
    style.backgroundImage=`radial-gradient(${stripe} 1.5px, transparent 1.5px)`; style.backgroundSize="14px 14px";
  } else if (d.pattern === "waves") {
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="64"><path d="M12 -16 Q0 0 12 16 T12 48 T12 80" fill="none" stroke="${stripe}" stroke-width="3"/></svg>`;
    style.backgroundImage=`url("data:image/svg+xml,${encodeURIComponent(svg)}")`; style.backgroundSize="24px 64px";
  }
  return style;
}
