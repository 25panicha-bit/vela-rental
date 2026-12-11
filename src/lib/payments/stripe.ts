import "server-only";
import Stripe from "stripe";
import type { DeliveryMethod } from "@/lib/availability/rules";

export function getStripeConfig(env: Record<string, string | undefined> = process.env) {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim();
  return {
    checkoutEnabled: env.STRIPE_CHECKOUT_ENABLED === "true",
    secretKey: secretKey || null,
    webhookSecret: webhookSecret || null,
    testMode: Boolean(secretKey?.startsWith("sk_test_")),
  };
}

export function createStripeClient(secretKey: string) {
  return new Stripe(secretKey, { appInfo: { name: "Vela Rental", version: "1.0.0" } });
}

function feeFromEnv(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && Math.round(amount * 100) === amount * 100 ? amount : null;
}

// Pickup is free unless the shop explicitly changes it. Delivery methods are
// disabled for online payment until the shop supplies their exact fee.
export function deliveryFeeFor(method: DeliveryMethod, env: Record<string, string | undefined> = process.env) {
  if (method === "pickup") return feeFromEnv(env.VELA_PICKUP_FEE) ?? 0;
  if (method === "messenger") return feeFromEnv(env.VELA_MESSENGER_FEE);
  return feeFromEnv(env.VELA_PARCEL_FEE);
}

export function bahtToMinor(amount: number) {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Invalid payment amount");
  return Math.round(amount * 100);
}

