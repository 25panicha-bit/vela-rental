"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/staff";
import { listCategoryCodes } from "@/lib/inventory/queries";
import {
  parseProductForm,
  readProductForm,
  type ProductFormErrors,
  type ProductFormValues,
} from "@/lib/inventory/product-form";
import { validateProductImage } from "@/lib/inventory/product-image";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { productPresentation } from "@/lib/website/wix-catalog";

export type SaveProductState = {
  values?: ProductFormValues;
  errors?: ProductFormErrors;
  message?: string;
  ok?: boolean;
};

const PRODUCT_IMAGE_LIMIT = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function productImageStoragePath(imageUrl: string) {
  try {
    const pathname = new URL(imageUrl).pathname;
    const marker = "/storage/v1/object/public/product-images/";
    const markerIndex = pathname.indexOf(marker);
    return markerIndex >= 0 ? decodeURIComponent(pathname.slice(markerIndex + marker.length)) : null;
  } catch {
    return null;
  }
}

// แปลง error จากฐานข้อมูลเป็นข้อความภาษาไทยที่แก้ไขได้
function describeDbError(error: { code?: string; message: string }): SaveProductState {
  if (error.code === "23505") {
    return { errors: { product_code: "รหัสชุดนี้มีอยู่แล้ว ใช้เลขรันอื่น" }, message: "บันทึกไม่สำเร็จ" };
  }
  if (error.code === "42501") {
    return { message: "บัญชีนี้ไม่มีสิทธิ์แก้ไขข้อมูลชุด (ต้องเป็นแอดมิน)" };
  }
  if (error.code === "23514") {
    return { message: `ข้อมูลไม่ผ่านเงื่อนไขของระบบ: ${error.message}` };
  }
  return { message: `บันทึกไม่สำเร็จ: ${error.message}` };
}

// เพิ่ม (ไม่มี id) หรือแก้ไข (มี id) ข้อมูลชุด + ราคาทุน/มูลค่าประกัน
// ตรวจสิทธิ์ในนี้เองทุกครั้ง และฐานข้อมูลตรวจซ้ำด้วย RLS ("admin manages products")
export async function saveProduct(_prev: SaveProductState, formData: FormData): Promise<SaveProductState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "") || null;
  const values = readProductForm(formData);

  const categories = await listCategoryCodes();
  const parsed = parseProductForm(
    values,
    categories.map((c) => c.code),
  );
  if (!parsed.ok) {
    return { values, errors: parsed.errors, message: "กรุณาแก้ไขช่องที่มีข้อความสีแดง" };
  }

  const supabase = await createSupabaseServerClient();
  const imageFiles = formData
    .getAll("images")
    .filter((value): value is File => value instanceof File && value.size > 0);
  if (imageFiles.length > PRODUCT_IMAGE_LIMIT) {
    return { values, message: `เพิ่มรูปได้ครั้งละไม่เกิน ${PRODUCT_IMAGE_LIMIT} รูปต่อชุด` };
  }
  const checkedImages = [];
  for (const image of imageFiles) {
    const checked = await validateProductImage(image);
    if (!checked.ok) {
      return { values, message: checked.message };
    }
    checkedImages.push(checked);
  }

  const productRecord = parsed.data.product;
  let productId = id;

  if (productId) {
    const { data, error } = await supabase
      .from("products")
      .update(productRecord)
      .eq("id", productId)
      .select("id");
    if (error) {
      return { values, ...describeDbError(error) };
    }
    if (!data?.length) {
      return { values, message: "ไม่พบชุดนี้ หรือบัญชีนี้ไม่มีสิทธิ์แก้ไข" };
    }
  } else {
    const { data, error } = await supabase.from("products").insert(productRecord).select("id").single();
    if (error) {
      return { values, ...describeDbError(error) };
    }
    productId = data.id;
  }

  const { error: costsError } = await supabase
    .from("product_costs")
    .upsert({ product_id: productId, ...parsed.data.costs, updated_at: new Date().toISOString() });
  if (costsError) {
    if (!id) {
      // ชุดถูกสร้างแล้ว → ไปหน้าแก้ไขของชุดนั้น (กันกดบันทึกซ้ำแล้วรหัสชน)
      redirect(`/admin/inventory/${productId}?saved=costs_failed`);
    }
    return { values, message: `บันทึกรายละเอียดชุดแล้ว แต่บันทึกราคาทุน/มูลค่าประกันไม่สำเร็จ: ${costsError.message}` };
  }

  let uploadedCount = 0;
  let failedCount = 0;
  if (checkedImages.length) {
    const [{ data: lastImage }, { data: currentProduct }] = await Promise.all([
      supabase
        .from("product_images")
        .select("sort_order")
        .eq("product_id", productId)
        .order("sort_order", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from("products").select("main_image_url").eq("id", productId).single(),
    ]);
    let sortOrder = (lastImage?.sort_order ?? -1) + 1;
    const bucket = supabase.storage.from("product-images");
    const uploadedUrls: string[] = [];

    for (const checked of checkedImages) {
      const imagePath = `inventory/${crypto.randomUUID()}.${checked.extension}`;
      const { error: uploadError } = await bucket.upload(imagePath, checked.bytes, {
        contentType: checked.contentType,
        upsert: false,
      });
      if (uploadError) {
        failedCount += 1;
        continue;
      }
      const imageUrl = bucket.getPublicUrl(imagePath).data.publicUrl;
      const { error: imageRowError } = await supabase.from("product_images").insert({
        product_id: productId,
        image_url: imageUrl,
        sort_order: sortOrder,
      });
      if (imageRowError) {
        await bucket.remove([imagePath]);
        failedCount += 1;
        continue;
      }
      sortOrder += 1;
      uploadedCount += 1;
      uploadedUrls.push(imageUrl);
    }

    if (!currentProduct?.main_image_url && uploadedUrls[0]) {
      await supabase.from("products").update({ main_image_url: uploadedUrls[0] }).eq("id", productId);
    }
  }

  if (!id) {
    redirect(`/admin/inventory/${productId}?saved=${failedCount ? "images_partial" : "created"}`);
  }
  revalidatePath(`/product/${parsed.data.product.product_code}`);
  revalidatePath("/shop");
  refresh();
  return {
    values,
    ok: failedCount === 0,
    message: failedCount
      ? `บันทึกข้อมูลแล้ว · เพิ่มรูปสำเร็จ ${uploadedCount} รูป และไม่สำเร็จ ${failedCount} รูป`
      : uploadedCount
        ? `บันทึกข้อมูลและเพิ่มรูป ${uploadedCount} รูปเรียบร้อยแล้ว`
        : "บันทึกเรียบร้อยแล้ว",
  };
}

export async function deleteProductImage(
  productId: string,
  imageUrl: string,
  imageId: string | null,
  _formData: FormData,
) {
  await requireAdmin();
  if (!UUID.test(productId) || (imageId && !UUID.test(imageId)) || !imageUrl || imageUrl.length > 2000) {
    redirect("/admin/inventory");
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: product, error: productError }, { data: rows, error: rowsError }] = await Promise.all([
    supabase
      .from("products")
      .select("id,product_code,product_name,main_image_url")
      .eq("id", productId)
      .maybeSingle(),
    supabase
      .from("product_images")
      .select("id,image_url,sort_order")
      .eq("product_id", productId)
      .order("sort_order"),
  ]);
  if (productError || rowsError || !product) {
    redirect(`/admin/inventory/${productId}?saved=image_delete_failed`);
  }

  const galleryRows = (rows ?? []).filter((row) => row.sort_order >= 0);
  const hiddenUrls = (rows ?? []).filter((row) => row.sort_order < 0).map((row) => row.image_url);
  const visibleImages = productPresentation(
    product.product_code,
    product.product_name,
    product.main_image_url,
    galleryRows.map((row) => row.image_url),
    hiddenUrls,
  ).images;
  if (!visibleImages.includes(imageUrl)) {
    redirect(`/admin/inventory/${productId}?saved=image_delete_failed`);
  }

  const targetRow = imageId
    ? galleryRows.find((row) => row.id === imageId && row.image_url === imageUrl)
    : undefined;
  if (imageId && !targetRow) {
    redirect(`/admin/inventory/${productId}?saved=image_delete_failed`);
  }

  const previousMain = product.main_image_url;
  const mainWasRemoved = previousMain === imageUrl;
  const remainingGallery = galleryRows.filter(
    (row) => row.id !== targetRow?.id && row.image_url !== imageUrl,
  );
  if (mainWasRemoved) {
    const { error } = await supabase
      .from("products")
      .update({ main_image_url: remainingGallery[0]?.image_url ?? null })
      .eq("id", productId);
    if (error) redirect(`/admin/inventory/${productId}?saved=image_delete_failed`);
  }

  if (targetRow) {
    const { error } = await supabase
      .from("product_images")
      .delete()
      .eq("id", targetRow.id)
      .eq("product_id", productId);
    if (error) {
      if (mainWasRemoved) {
        await supabase.from("products").update({ main_image_url: previousMain }).eq("id", productId);
      }
      redirect(`/admin/inventory/${productId}?saved=image_delete_failed`);
    }
  }

  if (!hiddenUrls.includes(imageUrl)) {
    const { error } = await supabase.from("product_images").insert({
      product_id: productId,
      image_url: imageUrl,
      sort_order: -1,
    });
    if (error) redirect(`/admin/inventory/${productId}?saved=image_delete_failed`);
  }

  const storagePath = productImageStoragePath(imageUrl);
  if (storagePath && (targetRow || mainWasRemoved)) {
    await supabase.storage.from("product-images").remove([storagePath]);
  }

  revalidatePath(`/admin/inventory/${productId}`);
  revalidatePath(`/product/${product.product_code}`);
  revalidatePath("/shop");
  redirect(`/admin/inventory/${productId}?saved=image_deleted`);
}
