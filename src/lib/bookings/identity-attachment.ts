import "server-only";
import { randomUUID } from "node:crypto";
import { requireStaff } from "@/lib/auth/staff";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { prepareIdentityImage } from "./identity-image";

export const IDENTITY_DOCUMENT_BUCKET = "identity-documents";
const fileName = (customerId: string, documentId: string) => `${customerId}/${documentId}.jpg`;

export async function getIdentityAttachmentState(customerId: string): Promise<"none" | "attached" | "removed"> {
  const staff = await requireStaff();
  if (staff.role !== "admin" || !staff.canViewIdentityDocuments) throw new Error("ไม่มีสิทธิ์ดูเอกสาร");
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("customer_verifications")
    .select("document_storage_path, document_deleted_at")
    .eq("customer_id", customerId)
    .eq("status", "verified")
    .order("verified_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(1).maybeSingle();
  if (error) throw new Error("เรียกดูสถานะเอกสารไม่สำเร็จ");
  if (data?.document_deleted_at) return "removed";
  return data?.document_storage_path ? "attached" : "none";
}

export async function recordIdentityAttachment(customerId: string, file: File) {
  const staff = await requireStaff();
  if (staff.role !== "admin" || !staff.canViewIdentityDocuments) {
    return { ok: false as const, message: "เฉพาะแอดมินที่มีสิทธิ์ตรวจบัตรจึงจะแนบรูปได้" };
  }
  const prepared = await prepareIdentityImage(file);
  if (!prepared.ok) return prepared;

  const db = createSupabaseAdminClient();
  const documentId = randomUUID();
  const path = fileName(customerId, documentId);
  const bucket = db.storage.from(IDENTITY_DOCUMENT_BUCKET);
  const upload = await bucket.upload(path, prepared.bytes, { contentType: "image/jpeg", upsert: false, cacheControl: "0" });
  if (upload.error) return { ok: false as const, message: "แนบรูปไม่สำเร็จ กรุณาลองใหม่ค่ะ" };

  const binding = await db.rpc("record_line_identity_attachment", {
    p_customer_id: customerId, p_document_id: documentId, p_staff_id: staff.userId,
  });
  if (!binding.error) return { ok: true as const, message: "บันทึกรูปหน้าบัตรแล้ว" };

  // A PostgreSQL rejection rolled back the binding. On an uncertain network failure,
  // check for a committed reference before reporting it, and never remove a linked file.
  const code = binding.error.message.match(/^VELA_[A-Z_]+(?=:)/)?.[0];
  if (binding.error.code === "P0001" || binding.error.code === "55P03") {
    await bucket.remove([path]).catch(() => undefined);
  } else {
    const linked = await db.from("customer_verifications").select("id").eq("document_storage_path", path).maybeSingle();
    if (linked.data) return { ok: true as const, message: "บันทึกรูปหน้าบัตรแล้ว" };
  }
  if (code === "VELA_DOCUMENT_EXISTS") return { ok: false as const, message: "ลูกค้าคนนี้เคยมีรูปหน้าบัตรบันทึกแล้ว กรุณาโหลดหน้าใหม่" };
  if (code === "VELA_INVALID_STATE") return { ok: false as const, message: "ลูกค้าคนนี้มีเอกสารที่รอตรวจอยู่ในระบบ" };
  return { ok: false as const, message: "บันทึกรูปไม่สำเร็จ กรุณาโหลดหน้าใหม่แล้วลองอีกครั้งค่ะ" };
}
