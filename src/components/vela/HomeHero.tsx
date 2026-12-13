import Link from 'next/link';
import type { WebsiteDesign } from '@/lib/website/design';
import { designText } from '@/lib/i18n/copy';
import type { Lang } from '@/lib/i18n/labels';
export default function HomeHero({design, lang = 'th'}:{design:WebsiteDesign; lang?: Lang}) {
 const title = designText(lang, design, 'title');
 const subtitle = designText(lang, design, 'subtitle');
 const button = designText(lang, design, 'primaryButton');
 return <section className="wix-hero">
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <picture>{!design.heroImage&&<source media="(max-width: 600px)" srcSet="/wix/hero-mobile.jpeg"/>}<img className="wix-hero-image" src={design.heroImage || '/wix/hero-desktop.jpeg'} alt={lang === 'en' ? 'Vela blue summer look' : 'ลุคสีฟ้าซัมเมอร์ของ Vela'} fetchPriority="high" /></picture>
   <div className="wix-hero-copy"><h1>{title} {subtitle}</h1><Link className="wix-button" href="/shop">{button}</Link></div>
   <p className="wix-hero-wordmark">{design.cardTitle.split('\n').map((line,i)=><span key={i}>{line}</span>)}</p>
 </section>;
}
