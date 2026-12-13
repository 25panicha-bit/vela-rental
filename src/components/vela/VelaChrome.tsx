import Link from 'next/link';
import {defaults,type WebsiteDesign} from '@/lib/website/design';
import StoreNavigation from './StoreNavigation';
import {storefrontLinks} from '@/lib/website/navigation';
import {pick, type Lang} from '@/lib/i18n/labels';
import {designText} from '@/lib/i18n/copy';
export function VelaHeader({design=defaults, lang='th'}:{design?:WebsiteDesign; lang?:Lang}){return <header className="wix-header">
 <div className="wix-promo">{designText(lang,design,'tagline')}</div><div className="wix-header-row"><Link href="/" aria-label={pick(lang,'กลับหน้าแรก Vela Wardrobe','Vela Wardrobe home')} className="wix-logo">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/wix/logo.png" alt={design.brand} width="190" height="55"/></Link><StoreNavigation lang={lang}/></div>
 </header>}
export function VelaFooter({design=defaults, lang='th'}:{design?:WebsiteDesign; lang?:Lang}){
 const policies = [
   [pick(lang,'นโยบายการคืนเงิน','Refund Policy'),'/refund-policy'],
   [pick(lang,'นโยบายการจัดส่ง','Shipping Policy'),'/shipping'],
   [pick(lang,'ข้อกำหนดและเงื่อนไข','Terms & Conditions'),'/terms'],
   [pick(lang,'นโยบายความเป็นส่วนตัว','Privacy Policy'),'/privacy'],
   [pick(lang,'กฎการเช่า','Rental Rules'),'/rental-rules'],
 ];
 return <footer className="wix-footer"><div className="wix-footer-inner"><nav aria-label={pick(lang,'เมนูท้ายเว็บ','Footer menu')}>{storefrontLinks.map(([th,en,href])=><Link key={href} href={href}>{pick(lang,th,en)}</Link>)}</nav><nav aria-label={pick(lang,'นโยบายร้าน','Store policies')}>{policies.map(([name,href])=><Link key={href} href={href}>{name}</Link>)}</nav><div className="wix-footer-note"><p>{design.footerTitle}</p><p>{designText(lang,design,'footerNote')}</p><a href="https://line.me/R/ti/p/%40281srklq" target="_blank" rel="noreferrer">LINE OA · @281srklq ↗</a></div></div></footer>;
}
export function VelaHeading({script,title,note}:{script:string;title:string;note?:string}){return <div className="wix-page-heading"><p>{script}</p><h1>{title}</h1>{note&&<p>{note}</p>}</div>}
