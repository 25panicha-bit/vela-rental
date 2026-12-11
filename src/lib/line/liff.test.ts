import test from "node:test";
import assert from "node:assert/strict";
import { buildLiffUrl, isLiffId, liffCallbackUrl, liffDestinationAfterInit, safeLiffDestination } from "./liff.ts";

const ID = "2012038138-AbCdEf12";

test("LIFF URLs keep the booking route, dates and delivery method", () => {
  assert.equal(
    buildLiffUrl(ID, "/booking?product=TH-DR-001&start=2026-12-10&end=2026-12-12&delivery=pickup"),
    `https://liff.line.me/${ID}/booking?product=TH-DR-001&start=2026-12-10&end=2026-12-12&delivery=pickup`,
  );
});

test("LIFF URL helpers reject malformed IDs and external or recursive destinations", () => {
  assert.equal(isLiffId(ID), true);
  assert.equal(isLiffId("not-a-liff-id"), false);
  assert.equal(safeLiffDestination("https://evil.example"), "/shop");
  assert.equal(safeLiffDestination("//evil.example"), "/shop");
  assert.equal(safeLiffDestination("/liff/shop"), "/shop");
  assert.equal(safeLiffDestination("/find-by-date?start=2026-12-10"), "/find-by-date?start=2026-12-10");
});

const ORIGIN = "https://vela.example";
const BOOKING = "/booking?product=CN-DR-004&start=2026-12-15&end=2026-12-17";

test("LINE callback at the site root preserves the entire booking selection for all delivery methods", () => {
  for (const delivery of ["pickup", "messenger", "parcel"]) {
    const booking = `${BOOKING}&delivery=${delivery}`;
    const pending = new URL("/liff", ORIGIN);
    pending.searchParams.set("liff.state", booking);
    assert.equal(liffDestinationAfterInit(pending), booking);

    const callback = new URL(ORIGIN);
    const returnUrl = `${ORIGIN}/liff${booking}`;
    callback.search = new URLSearchParams({
      code: "test-code",
      state: "test-state",
      liffClientId: "2012038138",
      liffRedirectUri: returnUrl,
    }).toString();
    const bridged = liffCallbackUrl(callback);
    assert.ok(bridged);
    assert.equal(bridged.pathname, "/liff/booking");
    assert.equal(bridged.searchParams.get("code"), "test-code");
    assert.equal(bridged.searchParams.get("liffRedirectUri"), returnUrl);
    assert.equal(liffDestinationAfterInit(bridged), booking);
    assert.equal(liffDestinationAfterInit(new URL("/liff?code=test-code", ORIGIN), booking), booking);

    callback.searchParams.set("liffRedirectUri", "https://other.example/liff/booking");
    assert.equal(liffCallbackUrl(callback), null);
    callback.searchParams.set("liffRedirectUri", `${ORIGIN}/shop`);
    assert.equal(liffCallbackUrl(callback), null);
  }
  assert.equal(liffCallbackUrl(new URL(ORIGIN)), null);
});

test("browsing pages open without waiting for LINE login; booking pages still need it", async () => {
  const { liffNeedsLogin, lineLoginFallbackUrl } = await import("./liff-routes.ts");
  for (const p of ["/find-by-date", "/find-by-date?start=2026-12-15", "/shop", "/rental-rules", "/product/CN-DR-004"]) {
    assert.equal(liffNeedsLogin(p), false, p);
  }
  for (const p of ["/booking?product=CN-DR-004", "/my-bookings", "/my-vela", "/link/confirm"]) {
    assert.equal(liffNeedsLogin(p), true, p);
  }
  assert.equal(liffNeedsLogin("/bookings-fake"), false);
  assert.equal(
    lineLoginFallbackUrl("/booking?product=CN-DR-004&start=2026-12-15&end=2026-12-17&delivery=parcel"),
    "/auth/line/start?next=%2Fbooking%3Fproduct%3DCN-DR-004%26start%3D2026-12-15%26end%3D2026-12-17%26delivery%3Dparcel",
  );
  assert.equal(lineLoginFallbackUrl("https://evil.example"), "/auth/line/start?next=%2Fshop");
});
