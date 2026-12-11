import { NextResponse, type NextRequest } from "next/server";
import { getPublicProduct, quoteRental } from "@/lib/availability/service";
import { bookingSummaryPath, isQuotedDelivery, saveDeliveryRequest } from "@/lib/bookings/delivery-requests";
import { isIsoDate } from "@/lib/calendar/dates";
import { getCustomerSession } from "@/lib/customer/session";
import { customerLoginUrl } from "@/lib/line/customer-login";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if ((origin && origin !== request.nextUrl.origin) || request.headers.get("sec-fetch-site") === "cross-site") {
    return new Response(null, { status: 403 });
  }
  const form = await request.formData();
  const productCode = String(form.get("product") ?? "").slice(0, 40);
  const start = form.get("start");
  const end = form.get("end");
  const delivery = form.get("delivery");
  const area = String(form.get("area") ?? "").trim();
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url), 303);
  if (!isIsoDate(start) || !isIsoDate(end) || !isQuotedDelivery(delivery) || !productCode) return go("/find-by-date");

  const fallback = (note?: string) => bookingSummaryPath(productCode, start, end, delivery, note);
  const session = await getCustomerSession();
  if (!session) return go(customerLoginUrl(fallback()));
  if (area.length > 200) return go(fallback("delivery_request_invalid"));
  const product = await getPublicProduct(productCode);
  if (!product) return go(fallback("invalid"));
  const quote = await quoteRental(product.id, start, end, delivery);
  if (!quote.ok) return go(fallback("unavailable"));

  try {
    await saveDeliveryRequest({ customerId: session.cid, productId: product.id, start, end, delivery }, area);
    return go("/my-bookings?delivery=requested");
  } catch {
    return go(fallback("delivery_request_error"));
  }
}
