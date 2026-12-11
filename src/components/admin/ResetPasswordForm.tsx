"use client";

import { useActionState } from "react";
import { updatePassword, type PasswordResetState } from "@/app/admin/actions";

const initialState: PasswordResetState = {};

export default function ResetPasswordForm() {
  const [state, formAction, pending] = useActionState(updatePassword, initialState);

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          className="rounded-lg border px-3 py-2.5 text-base"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        ยืนยันรหัสผ่านใหม่
        <input
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          className="rounded-lg border px-3 py-2.5 text-base"
        />
      </label>
      <p aria-live="polite" className="min-h-5 text-sm text-red-600">
        {state.error}
      </p>
      <button type="submit" disabled={pending} className="rounded-full bg-cherry px-4 py-2.5 text-sm font-medium text-paper disabled:opacity-50">
        {pending ? "กำลังบันทึก…" : "บันทึกรหัสผ่านใหม่"}
      </button>
    </form>
  );
}
