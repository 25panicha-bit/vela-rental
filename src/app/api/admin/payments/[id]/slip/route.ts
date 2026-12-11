import { getStaffSession } from "@/lib/auth/staff";
import { ADMIN_PAYMENT_SLIP_BUCKET, adminPaymentSlipObject } from "@/lib/bookings/payment-slip";
import { isUuid } from "@/lib/bookings/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getStaffSession();
  if (session.status === "signed_out") return new Response(null, { status: 401, headers: privateHeaders });
  if (session.status !== "staff" || session.staff.role !== "admin") {
    return new Response(null, { status: 403, headers: privateHeaders });
  }
  const { id } = await params;
  if (!isUuid(id)) return new Response(null, { status: 404, headers: privateHeaders });

  const db = createSupabaseAdminClient();
  const { data: payment, error } = await db.from("payments").select("booking_id, slip_image_path")
    .eq("id", id).eq("payment_type", "customer_payment").maybeSingle();
  if (error) return new Response(null, { status: 503, headers: privateHeaders });
  const object = payment && adminPaymentSlipObject(payment.slip_image_path, payment.booking_id);
  if (!object) return new Response(null, { status: 404, headers: privateHeaders });
  const { data: image } = await db.storage.from(ADMIN_PAYMENT_SLIP_BUCKET).download(object);
  if (!image || image.type !== "image/jpeg") return new Response(null, { status: 404, headers: privateHeaders });
  return new Response(image, {
    headers: { ...privateHeaders, "Content-Type": "image/jpeg", "Content-Disposition": "inline" },
  });
}
