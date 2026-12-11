import Link from 'next/link';
import {defaults,type WebsiteDesign} from '@/lib/website/design';
import StoreNavigation from './StoreNavigation';
import {storefrontLinks} from '@/lib/website/navigation';
export function VelaHeader({design=defaults}:{design?:WebsiteDesign}){return <header className="wix-header">
 <div className="wix-promo">{design.tagline}</div><div className="wix-header-row"><Link href="/" aria-label="Vela Wardrobe home" className="wix-logo">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/wix/logo.png" alt={design.brand} width="190" height="55"/></Link><StoreNavigation/></div>
 </header>}
export function VelaFooter({design=defaults}:{design?:WebsiteDesign}){return <footer className="wix-footer"><div className="wix-footer-inner"><nav aria-label="Footer menu">{storefrontLinks.map(([name,href])=><Link key={href} href={href}>{name}</Link>)}</nav><nav aria-label="Store policies">{[['Refund Policy','/refund-policy'],['Shipping Policy','/shipping'],['Terms & Conditions','/terms'],['Privacy Policy','/privacy'],['Rental Rules','/rental-rules']].map(([name,href])=><Link key={href} href={href}>{name}</Link>)}</nav><div className="wix-footer-note"><p>{design.footerTitle}</p><p>{design.footerNote}</p><a href="https://line.me/R/ti/p/%40281srklq" target="_blank" rel="noreferrer">LINE OA · @281srklq ↗</a></div></div></footer>}
export function VelaHeading({script,title,note}:{script:string;title:string;note?:string}){return <div className="wix-page-heading"><p>{script}</p><h1>{title}</h1>{note&&<p>{note}</p>}</div>}
