import Link from 'next/link';
import type { WebsiteDesign } from '@/lib/website/design';
export default function HomeHero({design}:{design:WebsiteDesign}) {
 return <section className="wix-hero">
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <picture>{!design.heroImage&&<source media="(max-width: 600px)" srcSet="/wix/hero-mobile.jpeg"/>}<img className="wix-hero-image" src={design.heroImage || '/wix/hero-desktop.jpeg'} alt="Vela blue summer look" fetchPriority="high" /></picture>
   <div className="wix-hero-copy"><h1>{design.title} {design.subtitle}</h1><Link className="wix-button" href="/shop">{design.primaryButton}</Link></div>
   <p className="wix-hero-wordmark">{design.cardTitle.split('\n').map((line,i)=><span key={i}>{line}</span>)}</p>
 </section>;
}
