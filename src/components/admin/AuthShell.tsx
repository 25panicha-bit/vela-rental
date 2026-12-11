import Image from "next/image";
import Link from "next/link";
export default function AuthShell({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <main className="vela-admin admin-auth">
    <Link href="/" className="admin-auth-back">← กลับหน้าร้าน</Link>
    <div className="admin-auth-card">
      <div className="admin-auth-brand"><Image src="/wix/logo.png" alt="Vela Wardrobe" width={190} height={55} priority /><p>YOUR STORE, YOUR SPACE.</p></div>
      <div className="p-7"><h1 className="text-2xl font-semibold">{title}</h1>{note && <p className="mt-2 text-sm text-muted">{note}</p>}{children}</div>
    </div>
  </main>;
}
