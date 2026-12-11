"use client";

import { useFormStatus } from "react-dom";

export function StripeCheckoutButton({ label = "ชำระเงินและยืนยันการจอง", pendingLabel = "กำลังเปิดหน้าชำระเงิน…" }: { label?: string; pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="vela-focus rounded-full bg-cherry px-6 py-3 text-center font-medium text-paper shadow-[0_4px_0_var(--cherry-deep)] disabled:cursor-wait disabled:opacity-60"
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

