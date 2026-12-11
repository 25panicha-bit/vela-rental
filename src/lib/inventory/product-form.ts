import type { Database } from "@/types/database";

export type ProductStatus = Database["public"]["Enums"]["product_status"];

export const PRODUCT_STATUSES: { value: ProductStatus; label: string }[] = [
  { value: "active", label: "พร้อมให้เช่า" },
  { value: "repair", label: "ส่งซ่อม" },
  { value: "lost", label: "สูญหาย" },
  { value: "retired", label: "เลิกให้เช่า" },
];

export function statusLabel(status: ProductStatus) {
  return PRODUCT_STATUSES.find((s) => s.value === status)?.label ?? status;
}

// ค่าที่กรอกในฟอร์ม (เก็บเป็นข้อความเพื่อแสดงกลับในฟอร์มได้ตรงตามที่พิมพ์)
export type ProductFormValues = {
  product_code: string;
  product_name: string;
  brand: string;
  size: string;
  colour: string;
  measurements: string;
  description: string;
  condition: string;
  rental_1_day: string;
  rental_3_day: string;
  rental_5_day: string;
  buffer_days: string; // "" = ใช้ค่าเริ่มต้นของร้าน
  status: string;
  cost_price: string;
  security_value: string;
};

export type ProductFormErrors = Partial<Record<keyof ProductFormValues, string>>;

export type ParsedProduct = {
  product: {
    product_code: string;
    brand_country: string;
    category: string;
    product_name: string;
    brand: string;
    size: string;
    colour: string;
    measurements: string;
    description: string;
    condition: string;
    rental_1_day: number;
    rental_3_day: number;
    rental_5_day: number;
    buffer_days: number | null;
    status: ProductStatus;
  };
  costs: { cost_price: number | null; security_value: number | null };
};

const FIELDS: (keyof ProductFormValues)[] = [
  "product_code", "product_name", "brand", "size", "colour", "measurements", "description", "condition",
  "rental_1_day", "rental_3_day", "rental_5_day", "buffer_days", "status", "cost_price", "security_value",
];

export function readProductForm(formData: FormData): ProductFormValues {
  const values = {} as ProductFormValues;
  for (const field of FIELDS) {
    values[field] = String(formData.get(field) ?? "").trim();
  }
  return values;
}

// รหัสชุด = ประเทศ-หมวด-เลขรัน เช่น TH-DR-001 (ประเทศและหมวดดึงจากรหัสอัตโนมัติ)
export const PRODUCT_CODE_PATTERN = /^([A-Z]{2})-([A-Z]{2,3})-(\d{3,})$/;

// ตัวเลขเงินบาท: รับ "1,200" หรือ "1200.50", ห้ามติดลบ
function parseBaht(raw: string, { required }: { required: boolean }): number | null | "invalid" {
  const cleaned = raw.replace(/,/g, "");
  if (cleaned === "") {
    return required ? "invalid" : null;
  }
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return "invalid";
  }
  return Number(cleaned);
}

// ตรวจข้อมูลฝั่งเซิร์ฟเวอร์ก่อนบันทึก (ฐานข้อมูลตรวจซ้ำอีกชั้นด้วย constraint)
export function parseProductForm(
  values: ProductFormValues,
  categoryCodes: string[],
): { ok: true; data: ParsedProduct } | { ok: false; errors: ProductFormErrors } {
  const errors: ProductFormErrors = {};

  const code = values.product_code.toUpperCase();
  const match = PRODUCT_CODE_PATTERN.exec(code);
  if (!match) {
    errors.product_code = "รูปแบบรหัสต้องเป็น ประเทศ-หมวด-เลข เช่น TH-DR-001";
  } else if (!categoryCodes.includes(match[2])) {
    errors.product_code = `ไม่มีหมวด "${match[2]}" ในระบบ (หมวดที่มี: ${categoryCodes.join(", ")})`;
  }

  if (!values.product_name) {
    errors.product_name = "กรุณากรอกชื่อชุด";
  }

  const prices = {} as Record<"rental_1_day" | "rental_3_day" | "rental_5_day", number>;
  for (const field of ["rental_1_day", "rental_3_day", "rental_5_day"] as const) {
    const parsed = parseBaht(values[field], { required: true });
    if (parsed === "invalid" || parsed === null) {
      errors[field] = "กรอกราคาเป็นตัวเลข 0 ขึ้นไป";
    } else {
      prices[field] = parsed;
    }
  }

  const costs = {} as ParsedProduct["costs"];
  for (const field of ["cost_price", "security_value"] as const) {
    const parsed = parseBaht(values[field], { required: false });
    if (parsed === "invalid") {
      errors[field] = "กรอกเป็นตัวเลข 0 ขึ้นไป หรือเว้นว่าง";
    } else {
      costs[field] = parsed;
    }
  }

  let bufferDays: number | null = null;
  if (values.buffer_days !== "") {
    if (!["0", "1", "2"].includes(values.buffer_days)) {
      errors.buffer_days = "เลือกได้ 0, 1 หรือ 2 วัน";
    } else {
      bufferDays = Number(values.buffer_days);
    }
  }

  const status = PRODUCT_STATUSES.find((s) => s.value === values.status)?.value;
  if (!status) {
    errors.status = "กรุณาเลือกสถานะ";
  }

  if (Object.keys(errors).length > 0 || !match || !status) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      product: {
        product_code: code,
        brand_country: match[1],
        category: match[2],
        product_name: values.product_name,
        brand: values.brand,
        size: values.size,
        colour: values.colour,
        measurements: values.measurements,
        description: values.description,
        condition: values.condition,
        ...prices,
        buffer_days: bufferDays,
        status,
      },
      costs,
    },
  };
}
