import Link from "next/link";
import type { ReactNode } from "react";

// ชิ้นส่วน UI ของหลังบ้านใหม่ (ใช้ร่วมกันทุกหน้า) — สไตล์อยู่ใน src/app/admin-shell.css
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="ad-page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="ad-sub">{subtitle}</p>}
      </div>
      {actions && <div className="ad-page-actions">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, href, tone = "neutral", hint }: { label: string; value: number | string; href?: string; tone?: "neutral" | "alert" | "ok"; hint?: string }) {
  const body = (
    <>
      <p className="ad-stat-label">{label}</p>
      <p className={`ad-stat-value ad-tone-${tone}`}>{value}</p>
      {hint && <p className="ad-stat-hint">{hint}</p>}
    </>
  );
  return href ? <Link href={href} className="ad-stat">{body}</Link> : <div className="ad-stat">{body}</div>;
}

export function Panel({ id, title, count, children, empty, emptyText }: { id?: string; title: string; count?: number; children?: ReactNode; empty?: boolean; emptyText?: string }) {
  return (
    <section id={id} className="ad-panel">
      <header className="ad-panel-head">
        <h2>{title}</h2>
        {count !== undefined && <span className={`ad-count ${count > 0 ? "ad-count-on" : ""}`}>{count}</span>}
      </header>
      {empty ? <p className="ad-empty">{emptyText ?? "ไม่มีรายการ"}</p> : <div className="ad-list">{children}</div>}
    </section>
  );
}

const PILL: Record<string, string> = {
  pending_payment: "ad-pill-warn",
  confirmed: "ad-pill-info",
  active: "ad-pill-ok",
  completed: "ad-pill-muted",
  cancelled: "ad-pill-muted",
};

export function StatusPill({ status, label }: { status: string; label: string }) {
  return <span className={`ad-pill ${PILL[status] ?? "ad-pill-muted"}`}>{label}</span>;
}
