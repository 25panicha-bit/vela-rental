"use client";

import { useActionState } from "react";
import { signIn, type SignInState } from "@/app/admin/actions";

const initialState: SignInState = {};

export default function LoginForm() {
  const [state, formAction, pending] = useActionState(signIn, initialState);

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        อีเมล
        <input name="email" type="email" autoComplete="email" required className="rounded-lg border px-3 py-2.5 text-base" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        รหัสผ่าน
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="rounded-lg border px-3 py-2.5 text-base"
        />
      </label>
      <p aria-live="polite" className="min-h-5 text-sm text-red-600">
        {state.error}
      </p>
      <button type="submit" disabled={pending} className="rounded-full bg-cherry px-4 py-2.5 text-sm font-medium text-paper disabled:opacity-50">
        {pending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
      </button>
    </form>
  );
}
