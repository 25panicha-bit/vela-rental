import assert from "node:assert/strict";
import test from "node:test";
import { PRODUCT_IMAGE_MAX_BYTES, validateProductImage } from "./product-image.ts";

test("accepts real JPG, PNG and WebP signatures", async () => {
  const files = [
    new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], "look.jpg", { type: "image/jpeg" }),
    new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], "look.png", { type: "image/png" }),
    new File([new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80])], "look.webp", { type: "image/webp" }),
  ];

  for (const file of files) {
    assert.equal((await validateProductImage(file)).ok, true);
  }
});

test("rejects fake, unsupported and oversized images", async () => {
  const fake = new File(["not an image"], "look.png", { type: "image/png" });
  const svg = new File(["<svg/>"] , "look.svg", { type: "image/svg+xml" });
  const oversized = new File([new Uint8Array(PRODUCT_IMAGE_MAX_BYTES + 1)], "look.jpg", { type: "image/jpeg" });

  assert.equal((await validateProductImage(fake)).ok, false);
  assert.equal((await validateProductImage(svg)).ok, false);
  assert.equal((await validateProductImage(oversized)).ok, false);
});
