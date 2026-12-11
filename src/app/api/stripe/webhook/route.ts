import Stripe from "stripe";
import { createStripeClient, getStripeConfig } from "@/lib/payments/stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getMessagingConfig } from "@/lib/line/config";
import { dispatchQueuedNotifications } from "@/lib/line/dispatcher";
import { createSupabaseNotificationStore } from "@/lib/line/supabase-store";
import { readWebhookBody } from "@/lib/line/request-body";

function paymentIntentId(session: Stripe.Checkout.Session) {
  return typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? "";
}

async function tryDispatchLine() {
  const config = getMessagingConfig();
  if (!config?.sendingEnabled) return;
  const db = createSupabaseAdminClient();
  await dispatchQueuedNotifications({ store: createSupabaseNotificationStore(db), config, limit: 20 });
}

export async function POST(request: Request) {
  const config = getStripeConfig();
  if (!config.secretKey || !config.webhookSecret) {
    return Response.json({ error: "Stripe webhook is not configured" }, { status: 503 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) return Response.json({ error: "missing signature" }, { status: 400 });

  const rawBody = await readWebhookBody(request, 512 * 1024);
  if (rawBody === null) return Response.json({ error: "payload too large" }, { status: 413 });
  let event: Stripe.Event;
  try {
    event = createStripeClient(config.secretKey).webhooks.constructEvent(rawBody, signature, config.webhookSecret);
  } catch {
    return Response.json({ error: "invalid signature" }, { status: 400 });
  }

  const db = createSupabaseAdminClient();
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const checkout = event.data.object;
    if (checkout.payment_status !== "paid") return Response.json({ received: true });
    const bookingId = checkout.metadata?.booking_id;
    const customerId = checkout.metadata?.customer_id;
    if (!bookingId || !customerId || checkout.amount_total === null || !checkout.currency) {
      return Response.json({ error: "missing trusted checkout metadata" }, { status: 400 });
    }
    const { error } = await db.rpc("finalize_stripe_checkout", {
      p_event_id: event.id,
      p_event_type: event.type,
      p_checkout_session_id: checkout.id,
      p_payment_intent_id: paymentIntentId(checkout),
      p_booking_id: bookingId,
      p_customer_id: customerId,
      p_amount_minor: checkout.amount_total,
      p_currency: checkout.currency,
    });
    if (error) {
      console.error("[stripe-webhook] payment rejected by database:", error.code ?? "db_error");
      return Response.json({ error: "payment could not be finalized" }, { status: 500 });
    }
    await tryDispatchLine();
  } else if (event.type === "checkout.session.async_payment_failed") {
    const checkout = event.data.object;
    const { error } = await db.rpc("mark_stripe_checkout_failed", {
      p_event_id: event.id,
      p_event_type: event.type,
      p_checkout_session_id: checkout.id,
    });
    if (error) return Response.json({ error: "payment failure could not be recorded" }, { status: 500 });
  }

  return Response.json({ received: true });
}
