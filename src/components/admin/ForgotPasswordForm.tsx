"use client";

import { useActionState } from "react";
import { requestPasswordReset, type PasswordResetState } from "@/app/admin/actions";

const initialState: PasswordResetState = {};

export default function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(requestPasswordReset, initialState);

  if (state.sent) {
    return (
      <p className="mt-6 text-sm">
        ถ้าอีเมลนี้มีบัญชีในระบบ เราได้ส่งลิงก์ตั้งรหัสผ่านใหม่ไปแล้ว กรุณาเปิดลิงก์ใน<strong>เบราว์เซอร์นี้</strong>ภายใน 1 ชั่วโมง
      </p>
    );
  }

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        อีเมลของบัญชี
        <input name="email" type="email" autoComplete="email" required className="rounded-lg border px-3 py-2.5 text-base" />
      </label>
      <p aria-live="polite" className="min-h-5 text-sm text-red-600">
        {state.error}
      </p>
      <button type="submit" disabled={pending} className="rounded-full bg-cherry px-4 py-2.5 text-sm font-medium text-paper disabled:opacity-50">
        {pending ? "กำลังส่ง…" : "ส่งลิงก์ตั้งรหัสผ่านใหม่"}
      </button>
    </form>
  );
}
