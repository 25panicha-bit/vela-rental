import { readFile } from "node:fs/promises";

const projectRoot = new URL("../", import.meta.url);
const envPath = new URL(".env.local", projectRoot);
const imagePath = process.argv[2];

if (!imagePath) {
  throw new Error("Usage: node scripts/set-line-rich-menu.mjs /absolute/path/to/menu.png");
}

function parseEnv(source) {
  const values = {};
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

async function lineRequest(url, token, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...init.headers,
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`LINE API ${response.status}: ${body.slice(0, 500)}`);
  }

  if (response.status === 204) return null;
  const contentType = response.headers.get("content-type") ?? "";
  return contentType.includes("application/json") ? response.json() : response.text();
}

const env = parseEnv(await readFile(envPath, "utf8"));
const token = env.LINE_MESSAGING_CHANNEL_ACCESS_TOKEN;
if (!token) throw new Error("LINE_MESSAGING_CHANNEL_ACCESS_TOKEN is missing");
const liffId = env.NEXT_PUBLIC_LINE_LIFF_ID;
if (!/^\d{5,20}-[A-Za-z0-9_-]{4,64}$/.test(liffId ?? "")) {
  throw new Error("NEXT_PUBLIC_LINE_LIFF_ID is missing or invalid");
}
const imageContentType = /\.jpe?g$/i.test(imagePath) ? "image/jpeg" : "image/png";

const liff = (path) => `https://liff.line.me/${liffId}${path}`;
const menu = {
  size: { width: 2500, height: 1686 },
  selected: true,
  name: "Velabkk member rich menu 2026-11-10",
  chatBarText: "VELA MENU",
  areas: [
    {
      bounds: { x: 0, y: 0, width: 833, height: 843 },
      action: { type: "uri", label: "Shop", uri: liff("/shop") },
    },
    {
      bounds: { x: 833, y: 0, width: 834, height: 843 },
      action: { type: "uri", label: "Rental Rules", uri: liff("/rental-rules") },
    },
    {
      bounds: { x: 1667, y: 0, width: 833, height: 843 },
      action: { type: "uri", label: "Member Points", uri: liff("/my-vela") },
    },
    {
      bounds: { x: 0, y: 843, width: 833, height: 843 },
      action: { type: "uri", label: "My Bookings", uri: liff("/my-bookings") },
    },
    {
      bounds: { x: 833, y: 843, width: 834, height: 843 },
      action: { type: "uri", label: "Check Available Date", uri: liff("/find-by-date") },
    },
    {
      bounds: { x: 1667, y: 843, width: 833, height: 843 },
      action: { type: "message", label: "Chat with Admin", text: "ขอคุยกับแอดมินค่ะ" },
    },
  ],
};

let richMenuId;
try {
  const bot = await lineRequest("https://api.line.me/v2/bot/info", token);
  const created = await lineRequest("https://api.line.me/v2/bot/richmenu", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(menu),
  });
  richMenuId = created.richMenuId;

  const image = await readFile(imagePath);
  await lineRequest(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, token, {
    method: "POST",
    headers: { "Content-Type": imageContentType },
    body: image,
  });

  await lineRequest(`https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`, token, {
    method: "POST",
  });

  const current = await lineRequest("https://api.line.me/v2/bot/user/all/richmenu", token);
  if (current.richMenuId !== richMenuId) throw new Error("Default rich menu verification failed");

  console.log(JSON.stringify({
    ok: true,
    account: bot.displayName,
    basicId: bot.basicId,
    richMenuId,
    areas: menu.areas.length,
  }));
} catch (error) {
  if (richMenuId) {
    try {
      await lineRequest(`https://api.line.me/v2/bot/richmenu/${richMenuId}`, token, { method: "DELETE" });
    } catch {
      // Leave the original error intact if cleanup is unavailable.
    }
  }
  throw error;
}
