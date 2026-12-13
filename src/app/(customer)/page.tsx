import {Suspense} from 'react';
import Link from 'next/link';
import Image from 'next/image';
import HomeHero from '@/components/vela/HomeHero';
import InspirationGallery from '@/components/vela/InspirationGallery';
import StyleRequest from '@/components/vela/StyleRequest';
import {getWebsiteDesign} from '@/lib/website/store';
import {getPublicProduct} from '@/lib/availability/service';
import {getLang} from '@/lib/i18n/server';
import {pick} from '@/lib/i18n/labels';
export default function HomePage(){return <Suspense fallback={<p className="p-8">กำลังเปิดร้าน…</p>}><HomeContent/></Suspense>}
async function HomeContent(){const [design,featured,lang]=await Promise.all([getWebsiteDesign(),getPublicProduct("CN-TP-002"),getLang()]);return <>
 <HomeHero design={design}/>
 <section className="wix-looks" aria-labelledby="choose-look"><h2 id="choose-look">Choose ur look</h2><div className="wix-look-grid">{[
 ['Everyday','Easy looks for coffee runs & days out.','everyday',[1200,900,75,61,1131,858]],['Date Night','A little dressed up for someone special.','date-night',[736,552,80,37,656,516]],['Holiday','Vacation-ready looks for your next getaway.','holiday',[1200,1200,192,256,1007,943]]
 ].map(([title,copy,id,box])=>{const [w,h,l,t,r,b]=box as number[];const cw=r-l,ch=b-t;/* ครอปขอบขาวของรูปโฟลเดอร์ให้ทุกอันสูงเท่ากัน */return <article className="wix-look" key={id as string}><h3>{title}</h3><p>{copy}</p><div className="vela-look-media" style={{aspectRatio:`${cw}/${ch}`}}><Image src={`/wix/${id}.jpeg`} alt={`${title} moodboard`} width={w} height={h} sizes="320px" style={{width:`${(w/cw)*100}%`,left:`${(-l/cw)*100}%`,top:`${(-t/ch)*100}%`}}/></div><Link className="wix-outline" href={`/find-by-date?look=${id}`}>{pick(lang,'เช็กวันว่าง →','Check dates →')}</Link></article>})}</div><div className="vela-look-cta"><Link className="vela-btn" href="/find-by-date">{pick(lang,'เช็กวันว่างก่อน แล้วเลือกชุด','Check dates first, then pick your outfit')}</Link></div></section>
 <section className="wix-welcome"><div><h2>Rent Our Unique<br/>Products</h2><p>Welcome to Velabkk ♡<br/>Your next favorite look starts here.</p><p>{design.description}</p><p>Need help with sizing or availability? Just send us a message—we’re happy to help.</p><p>Find your look. Make it your moment.</p><Link className="wix-button" href="/shop">Shop Now</Link></div><Link href="/how-to-rent" aria-label="How to rent with us"><Image src="/wix/how-to-rent.png" alt="How to rent with us — Vela rental guide" width={1080} height={1028} sizes="(min-width:800px) 50vw, 90vw"/></Link></section>
 <section className="wix-feature"><div className="wix-section-title"><h2>Tops</h2><Link className="wix-outline" href="/shop?category=TP">Shop All →</Link></div><div className="wix-feature-grid"><Link href="/product/CN-TP-002" className="wix-feature-photo"><Image src="/wix/featured.jpeg" alt="VENIU WENYU black and white lace tube top" width={900} height={1100} sizes="(min-width:800px) 55vw, 100vw"/></Link><div className="wix-feature-copy"><h2>VENIU WENYU</h2><h3>blake and white<br/>lace tube top</h3>{featured&&<><p>1 DAY&nbsp; {featured.rental_1_day} THB</p><p>3 DAYS {featured.rental_3_day} THB</p><p>5 DAYS {featured.rental_5_day} THB</p></>}<Link className="wix-button" href="/product/CN-TP-002">Shop more</Link></div></div></section>
 <section className="wix-inspo-banner"><Image src="/wix/inspo-banner.jpeg" alt="Sage green evening outfit inspiration" fill sizes="100vw"/><div><h2>Get the inspo<br/>before rent</h2><Link className="wix-outline" href="/inspo">OUTFIT INSPO</Link></div></section>
 <section className="wix-inspiration"><div className="wix-section-title"><h2>GET THE INSPO</h2><Link className="wix-outline" href="/inspo">See the pics →</Link></div><InspirationGallery/></section>
 <section className="wix-members"><div><h2>Become a member</h2><p>10% off&nbsp; Join for exclusive access and secret drops.</p><Link href="/my-bookings" className="wix-outline">Join with LINE →</Link><p className="wix-small">{pick(lang,'สอบถามสิทธิ์ส่วนลดกับร้านก่อนยืนยันการจอง','Ask us about member discounts before you confirm your booking')}</p></div><StyleRequest/></section>
 </>}
