import { getStaffSession } from "@/lib/auth/staff";
import { isUuid } from "@/lib/bookings/validation";
import { IDENTITY_DOCUMENT_BUCKET } from "@/lib/bookings/identity-attachment";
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
  if (session.status !== "staff") return new Response(null, { status: 401, headers: privateHeaders });
  if (session.staff.role !== "admin" || !session.staff.canViewIdentityDocuments) {
    return new Response(null, { status: 403, headers: privateHeaders });
  }
  const { id } = await params;
  if (!isUuid(id)) return new Response(null, { status: 404, headers: privateHeaders });

  const db = createSupabaseAdminClient();
  const { data: path, error } = await db.rpc("get_verified_identity_attachment", {
    p_customer_id: id, p_staff_id: session.staff.userId,
  });
  if (error || !path) return new Response(null, { status: error ? 503 : 404, headers: privateHeaders });
  const { data: image } = await db.storage.from(IDENTITY_DOCUMENT_BUCKET).download(path);
  if (!image || !["image/jpeg", "image/png", "image/heic"].includes(image.type)) {
    return new Response(null, { status: 404, headers: privateHeaders });
  }
  return new Response(image, {
    headers: { ...privateHeaders, "Content-Type": image.type, "Content-Disposition": "inline" },
  });
}
