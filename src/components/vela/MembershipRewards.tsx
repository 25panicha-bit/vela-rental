"use client";

import { useMemo, useState } from "react";

const rewards = [
  { stars: 20, title: "ลดค่าเช่า 5%", note: "ลดสูงสุด ฿100 · ใช้ได้กับค่าเช่าชุด", mark: "5%", tint: "#f3dede" },
  { stars: 40, title: "ส่ง Messenger ฟรี 1 เที่ยว", note: "มูลค่าสูงสุด ฿150 · เฉพาะพื้นที่ที่ร้านให้บริการ", mark: "FREE RIDE", tint: "#d3e3f1" },
  { stars: 80, title: "ลดค่าเช่า 10%", note: "ลดสูงสุด ฿250 · ใช้ได้กับค่าเช่าชุด", mark: "10%", tint: "#dce68a" },
  { stars: 120, title: "ลดค่าเช่า 15%", note: "ลดสูงสุด ฿400 · ใช้ได้กับค่าเช่าชุด", mark: "15%", tint: "#f2d88f" },
  { stars: 160, title: "ส่งฟรี 1 เที่ยว + ลด 10%", note: "Messenger สูงสุด ฿150 และส่วนลดค่าเช่าสูงสุด ฿250", mark: "VIP TREAT", tint: "#e7a6b7" },
] as const;

function progressPosition(stars: number) {
  if (stars <= 0) return 0;
  const thresholds = rewards.map((reward) => reward.stars);
  const positions = thresholds.map((_, index) => 10 + index * 20);
  if (stars <= thresholds[0]) return (stars / thresholds[0]) * positions[0];
  for (let index = 1; index < thresholds.length; index += 1) {
    if (stars <= thresholds[index]) {
      const ratio = (stars - thresholds[index - 1]) / (thresholds[index] - thresholds[index - 1]);
      return positions[index - 1] + ratio * (positions[index] - positions[index - 1]);
    }
  }
  return 100;
}

export default function MembershipRewards({ currentStars }: { currentStars: number }) {
  const defaultIndex = useMemo(() => {
    const next = rewards.findIndex((reward) => currentStars < reward.stars);
    return next === -1 ? rewards.length - 1 : next;
  }, [currentStars]);
  const [selectedIndex, setSelectedIndex] = useState(defaultIndex);
  const selected = rewards[selectedIndex];
  const ready = currentStars >= selected.stars;
  const progress = progressPosition(currentStars);

  return (
    <div className="mt-7 border-t border-paper/20 pt-6">
      <p className="mb-4 text-xs uppercase tracking-[0.18em] text-paper/65">เลือกดูรางวัลตามจำนวนดาว</p>
      <div className="relative">
        <div className="absolute left-[10%] right-[10%] top-[9px] h-1 rounded-full bg-paper/25" />
        <div className="absolute left-[10%] top-[9px] h-1 rounded-full bg-[#f2d88f]" style={{ width: `${Math.max(0, Math.min(80, progress - 10))}%` }} />
        <div className="relative grid grid-cols-5">
          {rewards.map((reward, index) => {
            const earned = currentStars >= reward.stars;
            const selectedStep = index === selectedIndex;
            return (
              <button
                key={reward.stars}
                type="button"
                aria-label={`ดูรางวัล ${reward.stars} ดาว: ${reward.title}`}
                aria-pressed={selectedStep}
                onClick={() => setSelectedIndex(index)}
                className="flex min-w-0 flex-col items-center text-paper"
              >
                <span className={`relative z-10 block h-[22px] w-[22px] rounded-full border-[5px] border-cherry-deep ${earned ? "bg-[#f2d88f]" : selectedStep ? "bg-paper" : "bg-paper/45"}`} />
                <span className={`mt-2 text-[10px] sm:text-xs ${selectedStep ? "font-bold text-[#f2d88f]" : "text-paper/70"}`}>{reward.stars}★</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 rounded-[20px] p-4 text-cherry-deep sm:p-5" style={{ backgroundColor: selected.tint }}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] opacity-70">Reward · {selected.stars} stars</p>
            <h2 className="mt-1 text-lg font-semibold sm:text-xl">{selected.title}</h2>
            <p className="mt-1 text-xs leading-5 opacity-75 sm:text-sm">{selected.note}</p>
          </div>
          <span className="max-w-20 text-right text-xl font-black leading-5 sm:text-2xl">{selected.mark}</span>
        </div>
        <button type="button" disabled className="mt-4 w-full cursor-not-allowed rounded-full bg-cherry-deep px-5 py-2.5 text-sm font-medium text-paper disabled:opacity-90">
          {ready ? `พร้อมแลก ${selected.stars}★ · เร็ว ๆ นี้` : `อีก ${selected.stars - currentStars}★ ถึงรางวัลนี้`}
        </button>
        <div className="mt-3 flex justify-center gap-1.5" aria-hidden="true">
          {rewards.map((reward, index) => <span key={reward.stars} className={`h-1.5 rounded-full ${index === selectedIndex ? "w-5 bg-cherry-deep" : "w-1.5 bg-cherry-deep/30"}`} />)}
        </div>
      </div>
    </div>
  );
}
