'use client';
import {useState} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {hidesMobileTabs, mobileTabs, storefrontLinks} from '@/lib/website/navigation';

const isActive = (pathname: string, href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

function TabIcon({name}: {name: (typeof mobileTabs)[number]['icon']}) {
  const common = {width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true};
  if (name === 'home') return <svg {...common}><path d="M4 11 12 4l8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5Z"/></svg>;
  if (name === 'calendar') return <svg {...common}><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/></svg>;
  if (name === 'hanger') return <svg {...common}><path d="M12 7.5a2 2 0 1 1 2-2"/><path d="M12 7.5v1.2L3.6 15.4a1 1 0 0 0 .6 1.8h15.6a1 1 0 0 0 .6-1.8L12 8.7"/></svg>;
  return <svg {...common}><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.6-4 3.1-6 7-6s6.4 2 7 6"/></svg>;
}

export default function StoreNavigation(){
 const [open,setOpen]=useState(false); const pathname=usePathname();
 const showTabs = !hidesMobileTabs(pathname);
 return <>
  <nav className="wix-desktop-nav" aria-label="เมนูหลัก">{storefrontLinks.map(([label,href])=><Link key={href} href={href} aria-current={isActive(pathname,href)?'page':undefined}>{label}</Link>)}</nav>
  <div className="wix-header-actions">
   <Link href="/my-bookings" className="wix-account">การจองของฉัน</Link>
   <Link href="/bag" className="wix-bag" aria-label="ชุดที่เก็บไว้"><svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true"><path d="M14 23.5s-9-5.2-9-11.4A4.9 4.9 0 0 1 14 9.4a4.9 4.9 0 0 1 9 2.7c0 6.2-9 11.4-9 11.4Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/></svg></Link>
   <button type="button" className="wix-menu-toggle" aria-label={open?'ปิดเมนู':'เปิดเมนู'} aria-expanded={open} aria-controls="mobile-store-menu" onClick={()=>setOpen(!open)}>{open?'✕':<><span/><span/><span/></>}</button>
  </div>
  {open&&<nav id="mobile-store-menu" className="wix-mobile-nav" aria-label="เมนู">
   {[...storefrontLinks,['การจองของฉัน','/my-bookings'] as const,['สะสมดาว · My Vela','/my-vela'] as const,['ชุดที่เก็บไว้','/bag'] as const].map(([label,href])=><Link key={href} href={href} onClick={()=>setOpen(false)}>{label}<span>→</span></Link>)}
  </nav>}
  {showTabs&&<nav className="vela-tabbar" aria-label="เมนูลัด">
   {mobileTabs.map(t=><Link key={t.href} href={t.href} aria-current={isActive(pathname,t.href)?'page':undefined}><TabIcon name={t.icon}/><span>{t.label}</span></Link>)}
  </nav>}
 </>;
}
