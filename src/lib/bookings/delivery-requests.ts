import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireStaff } from "@/lib/auth/staff";
import { bangkokToday, type IsoDate } from "@/lib/calendar/dates";

export function isQuotedDelivery(value: unknown): value is "messenger" | "parcel" {
  return value === "messenger" || value === "parcel";
}

export { bookingSummaryPath } from "./booking-urls";

type Selection = { customerId: string; productId: string; delivery: "messenger" | "parcel"; start: IsoDate; end: IsoDate };

export async function saveDeliveryRequest(selection: Selection, area: string) {
  const { error } = await createSupabaseAdminClient().from("delivery_booking_requests").upsert({
    customer_id: selection.customerId, product_id: selection.productId, delivery_method: selection.delivery,
    rental_start: selection.start, rental_end: selection.end, area,
  }, { onConflict: "customer_id,product_id,delivery_method,rental_start,rental_end", ignoreDuplicates: true });
  if (error) throw new Error("Could not save delivery request");
}

export async function getDeliveryRequest(selection: Selection) {
  const { data, error } = await createSupabaseAdminClient().from("delivery_booking_requests")
    .select("id, delivery_fee, bookings(id,status,payment_status,payment_deadline)")
    .eq("customer_id", selection.customerId).eq("product_id", selection.productId).eq("delivery_method", selection.delivery)
    .eq("rental_start", selection.start).eq("rental_end", selection.end).maybeSingle();
  if (error) throw new Error("Could not read delivery request");
  return data;
}

export function mayQuoteDelivery(booking: { status: string; payment_status: string } | null) {
  return !booking || (booking.status === "cancelled" && booking.payment_status === "unpaid");
}

export function mayResumeDelivery(booking: { status: string; payment_status: string; payment_deadline: string | null } | null) {
  return booking?.status === "pending_payment" && booking.payment_status === "unpaid" &&
    Boolean(booking.payment_deadline && Date.parse(booking.payment_deadline) > Date.now());
}

export async function listCustomerDeliveryRequests(customerId: string) {
  const { data, error } = await createSupabaseAdminClient().from("delivery_booking_requests")
    .select("id, delivery_method, rental_start, rental_end, delivery_fee, products(product_code, product_name), bookings(status,payment_status,payment_deadline)")
    .eq("customer_id", customerId).gte("rental_end", bangkokToday()).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error("Could not list delivery requests");
  return data.filter((r) => mayQuoteDelivery(r.bookings) || mayResumeDelivery(r.bookings));
}

export async function listAdminDeliveryRequests() {
  const staff = await requireStaff();
  if (staff.role !== "admin") return [];
  const { data, error } = await createSupabaseAdminClient().from("delivery_booking_requests")
    .select("id, delivery_method, rental_start, rental_end, area, delivery_fee, created_at, products(product_code,product_name), customers(name,line_display_name), bookings(status,payment_status), notifications(status)")
    .gte("rental_start", bangkokToday()).order("delivery_fee", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error("Could not list delivery requests");
  return data.filter((r) => mayQuoteDelivery(r.bookings));
}
