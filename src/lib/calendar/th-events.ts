// วันสำคัญและวันหยุดราชการของไทย (ใช้วางแผนแคมเปญ) — วันที่ตามปฏิทินสากลหรือวันหยุดราชการปี 2569 ที่ตรวจจากแหล่งประกาศ
// วันจันทรคติ (มาฆบูชา วิสาขบูชา ลอยกระทง ฯลฯ) ใส่ตามวันที่ประกาศของปีนั้น ๆ
export type ThaiEvent = { date: string; name: string; kind: "holiday" | "festival" | "season"; idea: string };

export const THAI_EVENTS: ThaiEvent[] = [
  { date: "2026-12-25", name: "คริสต์มาส", kind: "festival", idea: "ชุดปาร์ตี้ปีใหม่ / ลุคคริสต์มาส" },
  { date: "2026-12-31", name: "ส่งท้ายปี", kind: "festival", idea: "ชุดนับถอยหลัง ลุคปาร์ตี้ส่งท้ายปี" },
  { date: "2027-01-01", name: "วันขึ้นปีใหม่", kind: "holiday", idea: "Last-minute ชุดปีใหม่ เปิดจองล่วงหน้า" },
  { date: "2027-02-14", name: "วาเลนไทน์", kind: "festival", idea: "ชุดเดทไนท์ / Date night styling" },
  { date: "2027-03-08", name: "วันสตรีสากล", kind: "festival", idea: "ชุดทำงานผู้หญิง / Curated closet" },
  { date: "2027-04-06", name: "วันจักรี", kind: "holiday", idea: "ทริปหยุดยาว ชุดเที่ยว" },
  { date: "2027-04-13", name: "สงกรานต์", kind: "holiday", idea: "ชุดสงกรานต์ ชุดเที่ยวทะเล ทริปหยุดยาว" },
  { date: "2026-12-05", name: "วันพ่อแห่งชาติ", kind: "holiday", idea: "ชุดให้คุณแม่ / ชุดงานครอบครัว" },
  { date: "2026-08-12", name: "วันแม่แห่งชาติ", kind: "holiday", idea: "ชุดไปงานเลี้ยงแม่ / Family dinner" },
  { date: "2026-10-23", name: "วันปิยมหาราช", kind: "holiday", idea: "วันหยุดยาวกลางเดือนตุลา ชุดเที่ยว" },
  { date: "2026-07-28", name: "วันเฉลิมพระชนมพรรษา ร.10", kind: "holiday", idea: "วันหยุดราชการ ชุดงานสังคม" },
  { date: "2026-06-03", name: "วันเฉลิมพระชนมพรรษา พระราชินี", kind: "holiday", idea: "วันหยุดราชการ ชุดงานสังคม" },
  { date: "2026-05-01", name: "วันแรงงานแห่งชาติ", kind: "holiday", idea: "วันหยุดยาวต้นเดือน พ.ค. ชุดเที่ยว" },
  { date: "2026-03-03", name: "วันมาฆบูชา", kind: "holiday", idea: "ทริปหยุดยาวต้นเดือน มี.ค. ชุดเที่ยว" },
  { date: "2026-03-08", name: "วันสตรีสากล", kind: "festival", idea: "Curated closet: ชุดทำงานผู้หญิง" },
  { date: "2026-02-14", name: "วาเลนไทน์", kind: "festival", idea: "ชุดเดทไนท์ / Date night styling" },
  { date: "2026-04-13", name: "สงกรานต์", kind: "holiday", idea: "ชุดสงกรานต์ ชุดเที่ยวทะเล ทริปหยุดยาว" },
  { date: "2026-05-31", name: "วันวิสาขบูชา", kind: "holiday", idea: "ชุดทำบุญ / ชุดงานบวช" },
  { date: "2026-07-29", name: "วันอาสาฬหบูชา", kind: "holiday", idea: "ชุดทำบุญ" },
];

export function upcomingEvents(fromIso: string, days: number) {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = from + days * 86400000;
  return THAI_EVENTS.filter((e) => {
    const t = Date.parse(`${e.date}T00:00:00Z`);
    return t >= from && t < to;
  }).sort((a, b) => a.date.localeCompare(b.date));
}
