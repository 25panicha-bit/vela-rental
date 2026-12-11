"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { liffDestinationAfterInit } from "@/lib/line/liff";
import { liffNeedsLogin, lineLoginFallbackUrl } from "@/lib/line/liff-routes";

type LiffSdk = {
  init(config: { liffId: string }): Promise<void>;
  isLoggedIn(): boolean;
  login(config?: { redirectUri?: string }): void;
  getIDToken(): string | null;
};

function sdk() {
  return (window as unknown as { liff?: LiffSdk }).liff;
}

// รอ LINE ได้ไม่เกินนี้ ถ้าเกินให้ลูกค้าไปต่อได้ ไม่ค้างหน้าโหลด
const BROWSE_WAIT_MS = 4000; // หน้าดูชุด/เช็กวัน: ไปต่อเองอัตโนมัติ
const LOGIN_WAIT_MS = 8000; // หน้าจอง: แสดงปุ่มทางสำรอง

function withTimeout<T>(promise: Promise<T>, ms: number, label: string) {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(`timeout:${label}`)), ms);
    promise.then(
      (value) => { window.clearTimeout(timer); resolve(value); },
      (error) => { window.clearTimeout(timer); reject(error); },
    );
  });
}

type Phase = "loading" | "slow" | "failed";

export function LiffSessionBridge({ liffId, fallbackDestination }: { liffId: string; fallbackDestination: string }) {
  const started = useRef(false);
  const [phase, setPhase] = useState<Phase>("loading");
  const [step, setStep] = useState("1");
  const [destination, setDestination] = useState(fallbackDestination);

  const start = useCallback(async () => {
    if (started.current) return;
    const liff = sdk();
    if (!liff) return; // SDK ยังไม่มา — ตัวจับเวลาด้านล่างจะช่วยต่อ
    started.current = true;
    const entry = new URL(window.location.href);
    const planned = liffDestinationAfterInit(entry, fallbackDestination);
    const needsLogin = liffNeedsLogin(planned);
    const wait = needsLogin ? LOGIN_WAIT_MS : BROWSE_WAIT_MS;
    setDestination(planned);

    try {
      setStep("2");
      await withTimeout(liff.init({ liffId }), wait, "init");
      const next = liffDestinationAfterInit(new URL(window.location.href), planned);
      setDestination(next);

      if (!liff.isLoggedIn()) {
        if (!liffNeedsLogin(next)) { window.location.replace(next); return; }
        setStep("3");
        liff.login({ redirectUri: new URL(`/liff${next}`, entry.origin).href });
        return;
      }

      setStep("4");
      const idToken = liff.getIDToken();
      if (!idToken) throw new Error("no-id-token");
      const response = await withTimeout(
        fetch("/api/auth/line/liff", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken }),
          credentials: "same-origin",
          cache: "no-store",
        }),
        wait,
        "session",
      );
      if (!response.ok) throw new Error(`session-${response.status}`);
      window.location.replace(next);
    } catch {
      // ดูชุด/เช็กวันไม่ต้องล็อกอิน → พาไปหน้าที่เลือกเลย
      if (!needsLogin) { window.location.replace(planned); return; }
      setPhase("failed");
    }
  }, [fallbackDestination, liffId]);

  // กันกรณี onReady ของ Script ไม่ยิง (เช่น SDK ถูก cache ไว้แล้วในแอป LINE)
  useEffect(() => {
    const poll = window.setInterval(() => { if (sdk()) void start(); }, 250);
    const slow = window.setTimeout(() => {
      if (!started.current) {
        const planned = liffDestinationAfterInit(new URL(window.location.href), fallbackDestination);
        if (!liffNeedsLogin(planned)) { window.location.replace(planned); return; }
      }
      setPhase((p) => (p === "loading" ? "slow" : p));
    }, LOGIN_WAIT_MS);
    return () => { window.clearInterval(poll); window.clearTimeout(slow); };
  }, [fallbackDestination, start]);

  const showOptions = phase !== "loading";

  return (
    <div className="vela-card mt-6 px-5 py-8 text-center">
      <Script
        src="https://static.line-scdn.net/liff/edge/versions/2.31.1/sdk.js"
        strategy="afterInteractive"
        onReady={() => { void start(); }}
        onError={() => setPhase("failed")}
      />
      <p className="text-lg font-semibold text-ink" role="status">
        {phase === "failed" ? "เชื่อม LINE ไม่สำเร็จค่ะ" : phase === "slow" ? "LINE ตอบช้านิดนึงค่ะ" : "กำลังเปิดร้านให้นะคะ…"}
      </p>
      <p className="mt-2 text-sm leading-6 text-muted">
        {showOptions ? "เลือกทางที่สะดวกได้เลย ชุดและวันที่เลือกไว้ยังอยู่ครบค่ะ" : "ชุดและวันที่เลือกไว้จะยังอยู่ครบค่ะ"}
      </p>
      {showOptions && (
        <div className="mt-6 flex flex-col gap-3">
          <a href={lineLoginFallbackUrl(destination)} className="rounded-xl bg-[#06c755] px-6 py-3.5 text-base font-medium text-white">
            เข้าสู่ระบบด้วย LINE
          </a>
          <button type="button" onClick={() => window.location.reload()} className="rounded-xl border border-ink/30 px-6 py-3 text-ink">
            ลองใหม่อีกครั้ง
          </button>
          <a href={destination} className="py-2 text-sm text-cherry underline">ดูชุดในเว็บก่อน</a>
        </div>
      )}
      <p className="mt-6 text-[11px] text-muted/70" aria-hidden="true">ขั้น {step}</p>
    </div>
  );
}
