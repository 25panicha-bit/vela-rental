'use client';
import {useRouter} from 'next/navigation';
import {useTransition} from 'react';
import {LANG_COOKIE, type Lang} from '@/lib/i18n/labels';

// สลับภาษาไทย/English: เก็บในคุกกี้ แล้วรีเฟรชหน้าเดิม (ไม่ย้ายหน้า)
export default function LanguageSwitch({lang}: {lang: Lang}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (next: Lang) => {
    if (next === lang) return;
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    start(() => router.refresh());
  };
  return (
    <div className="vela-lang" role="group" aria-label={lang === 'en' ? 'Language' : 'ภาษา'} data-pending={pending || undefined}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.8 2.6 15.2 0 18M12 3c-2.6 2.8-2.6 15.2 0 18"/></svg>
      {(['th', 'en'] as const).map((code) => (
        <button key={code} type="button" aria-pressed={lang === code} onClick={() => set(code)}>
          {code === 'th' ? 'ไทย' : 'EN'}
        </button>
      ))}
    </div>
  );
}
