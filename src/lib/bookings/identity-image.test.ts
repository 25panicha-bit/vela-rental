import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { prepareIdentityImage } from "./identity-image.ts";

test("identity JPEGs are resized without keeping EXIF or exceeding the storage limit", async () => {
  const original = await sharp({
    create: { width: 2400, height: 1400, channels: 3, background: "white" },
  }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const file = new File([new Uint8Array(original)], "example.jpg", { type: "image/jpeg" });
  const result = await prepareIdentityImage(file);
  assert.ok(result.ok);
  const info = await sharp(result.bytes).metadata();
  assert.equal(info.height, 1800);
  assert.equal(info.width, 1050);
  assert.equal(info.exif, undefined);
  assert.ok(result.bytes.length <= 1536 * 1024);
});

test("identity upload rejects false JPEGs and images too small to read", async () => {
  const fake = new File(["plain text"], "example.jpg", { type: "image/jpeg" });
  assert.equal((await prepareIdentityImage(fake)).ok, false);
  const small = await sharp({
    create: { width: 390, height: 500, channels: 3, background: "white" },
  }).jpeg().toBuffer();
  assert.equal((await prepareIdentityImage(new File([new Uint8Array(small)], "example.jpg", { type: "image/jpeg" }))).ok, false);
});
