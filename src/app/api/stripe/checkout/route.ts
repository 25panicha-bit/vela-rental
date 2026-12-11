import { NextResponse, type NextRequest } from "next/server";
import { isIsoDate } from "@/lib/calendar/dates";
import { isDeliveryMethod } from "@/lib/availability/rules";
import { getPublicProduct, quoteRental } from "@/lib/availability/service";
import { getCustomerSession } from "@/lib/customer/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { bahtToMinor, createStripeClient, deliveryFeeFor, getStripeConfig } from "@/lib/payments/stripe";
import { customerLoginUrl } from "@/lib/line/customer-login";
import { bookingSummaryPath, isQuotedDelivery } from "@/lib/bookings/delivery-requests";
import { isUuid, parseBaht } from "@/lib/bookings/validation";

type BookingResult = {
  booking_id: string;
  booking_number: string;
  payment_deadline: string;
  total_due: number;
  existing_booking_id?: string;
};

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return !origin || origin === request.nextUrl.origin;
}

function messageCode(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("VELA_UNAVAILABLE") || message.includes("VELA_TOO_SOON")) return "unavailable";
  if (message.includes("VELA_SECURITY_VALUE_MISSING")) return "deposit_unavailable";
  if (message.includes("VELA_VERIFICATION")) return "verification";
  if (message.includes("VELA_DELIVERY_QUOTE_REQUIRED")) return "delivery_quote_changed";
  if (message.includes("VELA_DELIVERY_BOOKING_EXISTS")) return "delivery_booking_exists";
  return "error";
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ error: "invalid origin" }, { status: 403 });

  const form = await request.formData();
  const productCode = String(form.get("product") ?? "");
  const start = String(form.get("start") ?? "");
  const end = String(form.get("end") ?? "");
  const delivery = String(form.get("delivery") ?? "");
  const fallback = bookingSummaryPath(productCode, start, end, delivery);
  const back = (note: string) => NextResponse.redirect(new URL(bookingSummaryPath(productCode, start, end, delivery, note), request.url), 303);

  if (!isIsoDate(start) || !isIsoDate(end) || !isDeliveryMethod(delivery)) {
    return NextResponse.redirect(new URL(`${fallback}&checkout=invalid`, request.url), 303);
  }

  const session = await getCustomerSession();
  if (!session) {
    const login = new URL(customerLoginUrl(fallback), request.url);
    return NextResponse.redirect(login, 303);
  }

  const stripeConfig = getStripeConfig();
  if (!stripeConfig.checkoutEnabled || !stripeConfig.secretKey) {
    return NextResponse.redirect(new URL(`${fallback}&checkout=disabled`, request.url), 303);
  }

  const deliveryRequest = form.get("deliveryRequest");
  const deliveryFee = isQuotedDelivery(delivery) ? parseBaht(form.get("quotedFee"), { required: true }) : deliveryFeeFor(delivery);
  if (deliveryFee === null || !Number.isFinite(deliveryFee) || (isQuotedDelivery(delivery) && !isUuid(deliveryRequest))) return back("delivery_quote_changed");

  const product = await getPublicProduct(productCode);
  if (!product) return NextResponse.redirect(new URL(`${fallback}&checkout=invalid`, request.url), 303);
  if (!isQuotedDelivery(delivery) && !(await quoteRental(product.id, start, end, delivery)).ok) return back("unavailable");

  const db = createSupabaseAdminClient();
  let booking: BookingResult | null = null;
  let stripeSessionId: string | null = null;
  try {
    const result = isQuotedDelivery(delivery) && isUuid(deliveryRequest)
      ? await db.rpc("create_booking_from_delivery_request", {
        p_request_id: deliveryRequest, p_customer_id: session.cid, p_product_id: product.id,
        p_method: delivery, p_start: start, p_end: end, p_expected_fee: deliveryFee,
      })
      : await db.rpc("create_booking", {
      p_customer_id: session.cid,
      p_method: delivery,
      p_items: [{ product_id: product.id, rental_start: start, rental_end: end }],
      p_delivery_fee: deliveryFee,
      p_discount: 0,
      p_notes: "Online Stripe checkout",
      p_source: "line",
      p_verification_choice: "security_deposit",
      });
    const { data, error } = result;
    if (error) throw new Error(error.message);
    const created = data as unknown as BookingResult;
    if (created?.existing_booking_id) {
      const { data: previous } = await db.from("stripe_checkout_sessions").select("stripe_checkout_session_id")
        .eq("booking_id", created.existing_booking_id).eq("customer_id", session.cid).eq("status", "open")
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!previous) return back("delivery_checkout_pending");
      const checkout = await createStripeClient(stripeConfig.secretKey).checkout.sessions.retrieve(previous.stripe_checkout_session_id);
      return checkout.status === "open" && checkout.url ? NextResponse.redirect(checkout.url, 303) : back("delivery_booking_exists");
    }
    booking = created;
    if (!booking?.booking_id || !booking.booking_number || !Number.isFinite(Number(booking.total_due))) {
      throw new Error("Unexpected booking result");
    }

    const amountMinor = bahtToMinor(Number(booking.total_due));
    const stripe = createStripeClient(stripeConfig.secretKey);
    const now = Math.floor(Date.now() / 1000);
    const deadline = Math.floor(Date.parse(booking.payment_deadline) / 1000);
    const expiresAt = Math.min(Math.max(deadline, now + 30 * 60), now + 24 * 60 * 60);
    const checkout = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        payment_method_types: ["card", "promptpay"],
        client_reference_id: booking.booking_id,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "thb",
              unit_amount: amountMinor,
              product_data: {
                name: `${product.product_name} · ${booking.booking_number}`,
                description: `เช่า ${start} ถึง ${end}`,
              },
            },
          },
        ],
        metadata: {
          booking_id: booking.booking_id,
          booking_number: booking.booking_number,
          customer_id: session.cid,
        },
        payment_intent_data: {
          metadata: { booking_id: booking.booking_id, booking_number: booking.booking_number },
        },
        success_url: `${request.nextUrl.origin}/booking/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${request.nextUrl.origin}${bookingSummaryPath(productCode, start, end, delivery, "cancelled")}`,
        expires_at: expiresAt,
        locale: "auto",
      },
      { idempotencyKey: `vela-checkout-${booking.booking_id}` },
    );
    stripeSessionId = checkout.id;
    if (!checkout.url) throw new Error("Stripe Checkout did not return a URL");

    const { error: saveError } = await db.from("stripe_checkout_sessions").insert({
      booking_id: booking.booking_id,
      customer_id: session.cid,
      stripe_checkout_session_id: checkout.id,
      amount_minor: amountMinor,
      currency: "thb",
      status: "open",
      expires_at: new Date(expiresAt * 1000).toISOString(),
    });
    if (saveError) throw new Error(saveError.message);

    return NextResponse.redirect(checkout.url, 303);
  } catch (error) {
    // A failed setup must not leave the dress blocked for two hours.
    if (booking?.booking_id) {
      await db.rpc("cancel_booking_internal", {
        p_booking_id: booking.booking_id,
        p_reason: "stripe_checkout_setup_failed",
        p_actor_type: "system",
        p_actor_id: null,
      });
    }
    if (stripeSessionId && stripeConfig.secretKey) {
      try {
        await createStripeClient(stripeConfig.secretKey).checkout.sessions.expire(stripeSessionId);
      } catch {
        // Stripe also expires the session automatically; do not mask the original failure.
      }
    }
    console.error("[stripe-checkout] setup failed:", messageCode(error));
    return back(messageCode(error));
  }
}

