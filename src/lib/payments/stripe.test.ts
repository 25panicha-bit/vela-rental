import assert from "node:assert/strict";
import test from "node:test";
import { bahtToMinor, deliveryFeeFor, getStripeConfig } from "./stripe.ts";

test("Stripe stays disabled unless explicitly enabled", () => {
  assert.deepEqual(getStripeConfig({}), {
    checkoutEnabled: false,
    secretKey: null,
    webhookSecret: null,
    testMode: false,
  });
  const configured = getStripeConfig({
    STRIPE_CHECKOUT_ENABLED: "true",
    STRIPE_SECRET_KEY: "sk_test_example",
    STRIPE_WEBHOOK_SECRET: "whsec_example",
  });
  assert.equal(configured.checkoutEnabled, true);
  assert.equal(configured.testMode, true);
});

test("online checkout never invents an unknown delivery fee", () => {
  assert.equal(deliveryFeeFor("pickup", {}), 0);
  assert.equal(deliveryFeeFor("messenger", {}), null);
  assert.equal(deliveryFeeFor("parcel", {}), null);
  assert.equal(deliveryFeeFor("messenger", { VELA_MESSENGER_FEE: "120" }), 120);
  assert.equal(deliveryFeeFor("parcel", { VELA_PARCEL_FEE: "-1" }), null);
  assert.equal(deliveryFeeFor("parcel", { VELA_PARCEL_FEE: "10.123" }), null);
});

test("baht converts to Stripe minor units without floating point drift", () => {
  assert.equal(bahtToMinor(1299), 129900);
  assert.equal(bahtToMinor(10.25), 1025);
  assert.throws(() => bahtToMinor(0));
});
