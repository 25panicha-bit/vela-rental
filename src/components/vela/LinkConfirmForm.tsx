"use client";

import { useActionState } from "react";
import { confirmLinkAction, type ConfirmState } from "@/app/(customer)/link/actions";

export default function LinkConfirmForm({ needsPhoneCheck }: { needsPhoneCheck: boolean }) {
  const [state, action, pending] = useActionState<ConfirmState, FormData>(confirmLinkAction, {});
  return (
    <form action={action} className="mt-5 flex flex-col gap-4">
      {needsPhoneCheck && (
        <label className="text-sm">
          เลขท้าย 4 ตัวของเบอร์โทรที่ให้ร้านไว้
          <input
            name="phoneLast4"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            required
            autoComplete="off"
            className="mt-1 block w-32 rounded-lg border px-3 py-2.5 text-center text-lg tracking-[0.4em]"
          />
        </label>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirm" value="yes" required className="mt-1" />
        <span>ฉันยืนยันว่านี่คือการจองของฉัน และต้องการผูกกับบัญชี LINE นี้</span>
      </label>
      <p aria-live="polite" className="min-h-5 text-sm text-cherry">
        {state.message}
      </p>
      <button
        type="submit"
        disabled={pending}
        className="vela-focus rounded-full bg-cherry px-6 py-3 font-medium text-paper shadow-[0_4px_0_var(--cherry-deep)] disabled:opacity-50"
      >
        {pending ? "กำลังผูกบัญชี…" : "ผูกบัญชี LINE"}
      </button>
    </form>
  );
}
