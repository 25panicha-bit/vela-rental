// ประตูหน้าสำหรับ HTTPS tunnel ชั่วคราว (ทดสอบ webhook LINE เท่านั้น)
// tunnel ชี้มาที่ประตูนี้ (127.0.0.1:3100) ไม่ใช่ dev server ตรง ๆ
//   • ผ่านได้อย่างเดียว: POST /api/line/webhook → ส่งต่อไป http://127.0.0.1:3000 แบบ body ดิบ + x-line-signature
//   • ทุกอย่างอื่น (หน้าเว็บ, /admin, /api อื่น, server actions, ไฟล์ dev) → 404
//   • body เกิน 1 MB → 413 · ไม่ log body/ลายเซ็น/userId — log แค่เวลา, ผลลัพธ์, สถานะ
// รัน: node scripts/line-webhook-gateway.mjs   หยุด: Ctrl-C
import http from "node:http";

const LISTEN_PORT = 3100;
const TARGET = "http://127.0.0.1:3000/api/line/webhook";
const MAX_BODY = 1024 * 1024;

const server = http.createServer((req, res) => {
  const path = (req.url ?? "").split("?")[0];
  if (req.method !== "POST" || path !== "/api/line/webhook") {
    res.writeHead(404, { "content-type": "text/plain" }).end("not found");
    console.log(new Date().toISOString(), "blocked", req.method, path.slice(0, 60));
    return;
  }
  const chunks = [];
  let size = 0;
  req.on("data", (c) => {
    size += c.length;
    if (size > MAX_BODY) {
      res.writeHead(413).end();
      req.destroy();
    } else chunks.push(c);
  });
  req.on("end", async () => {
    if (res.writableEnded) return;
    try {
      const upstream = await fetch(TARGET, {
        method: "POST",
        headers: {
          "content-type": req.headers["content-type"] ?? "application/json",
          "x-line-signature": String(req.headers["x-line-signature"] ?? ""),
        },
        body: Buffer.concat(chunks), // body ดิบ ไม่แตะต้อง (ลายเซ็นต้องตรง)
        signal: AbortSignal.timeout(8000),
      });
      const text = await upstream.text();
      res.writeHead(upstream.status, { "content-type": "application/json" }).end(text);
      console.log(new Date().toISOString(), "webhook ->", upstream.status);
    } catch {
      res.writeHead(502).end();
      console.log(new Date().toISOString(), "webhook -> dev server unreachable (502)");
    }
  });
});

server.listen(LISTEN_PORT, "127.0.0.1", () => {
  console.log(`LINE webhook gateway on http://127.0.0.1:${LISTEN_PORT} → only POST /api/line/webhook is forwarded`);
});
