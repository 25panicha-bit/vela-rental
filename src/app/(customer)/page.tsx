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
import {designText} from '@/lib/i18n/copy';

export default function HomePage(){return <Suspense fallback={<p className="p-8">กำลังเปิดร้าน… / Opening…</p>}><HomeContent/></Suspense>}

async function HomeContent(){
 const [design,featured,lang]=await Promise.all([getWebsiteDesign(),getPublicProduct("CN-TP-002"),getLang()]);
 const looks=[
   {id:'everyday',title:pick(lang,'ใส่ประจำวัน','Everyday'),copy:pick(lang,'ลุคสบายๆ สำหรับกาแฟและเที่ยววันหยุด','Easy looks for coffee runs and days out.'),box:[1200,900,75,61,1131,858]},
   {id:'date-night',title:pick(lang,'ไปเดตหรือนัดพิเศษ','Date Night'),copy:pick(lang,'แต่งตัวสวยขึ้นนิดหนึ่งสำหรับคนพิเศษ','A little dressed up for someone special.'),box:[736,552,80,37,656,516]},
   {id:'holiday',title:pick(lang,'เที่ยวพักผ่อน','Holiday'),copy:pick(lang,'ลุคพร้อมไปเที่ยวทุกทริป','Vacation-ready looks for your next getaway.'),box:[1200,1200,192,256,1007,943]},
 ];
 return <>
 <HomeHero design={design} lang={lang}/>
 <section className="wix-looks" aria-labelledby="choose-look"><h2 id="choose-look">{pick(lang,'เลือกลุคของคุณ','Choose your look')}</h2><div className="wix-look-grid">{looks.map(({id,title,copy,box})=>{const [w,h,l,t,r,b]=box;const cw=r-l,ch=b-t;/* ครอปขอบขาวของรูปโฟลเดอร์ให้ทุกอันสูงเท่ากัน */return <article className="wix-look" key={id}><h3>{title}</h3><p>{copy}</p><div className="vela-look-media" style={{aspectRatio:`${cw}/${ch}`}}><Image src={`/wix/${id}.jpeg`} alt={pick(lang,`ลุค${title}`,`${title} moodboard`)} width={w} height={h} sizes="320px" style={{width:`${(w/cw)*100}%`,left:`${(-l/cw)*100}%`,top:`${(-t/ch)*100}%`}}/></div><Link className="wix-outline" href={`/find-by-date?look=${id}`}>{pick(lang,'เช็กวันว่าง →','Check dates →')}</Link></article>})}</div><div className="vela-look-cta"><Link className="vela-btn" href="/find-by-date">{pick(lang,'เช็กวันว่างก่อน แล้วเลือกชุด','Check dates first, then pick your outfit')}</Link></div></section>
 <section className="wix-welcome"><div><h2>{pick(lang,'เช่าชุดเอกลักษณ์ของเรา','Rent Our Unique Products')}</h2><p>{pick(lang,'ยินดีต้อนรับสู่ Velabkk ♡','Welcome to Velabkk ♡')}<br/>{pick(lang,'ลุคถัดไปที่คุณชอบเริ่มที่นี่','Your next favorite look starts here.')}</p><p>{designText(lang,design,'description')}</p><p>{pick(lang,'ไม่แน่ใจเรื่องไซซ์หรือวันว่าง ทักมาถามได้เลย ยินดีช่วยค่ะ','Need help with sizing or availability? Just send us a message. We are happy to help.')}</p><p>{pick(lang,'เลือกลุคของคุณ ให้เป็นช่วงเวลาของคุณ','Find your look. Make it your moment.')}</p><Link className="wix-button" href="/shop">{pick(lang,'ดูชุดทั้งหมด','Shop now')}</Link></div><Link href="/how-to-rent" aria-label={pick(lang,'วิธีเช่ากับเรา','How to rent with us')}><Image src="/wix/how-to-rent.png" alt={pick(lang,'วิธีเช่ากับ Vela','How to rent with us: Vela rental guide')} width={1080} height={1028} sizes="(min-width:800px) 50vw, 90vw"/></Link></section>
 <section className="wix-feature"><div className="wix-section-title"><h2>{pick(lang,'เสื้อท็อป','Tops')}</h2><Link className="wix-outline" href="/shop?category=TP">{pick(lang,'ดูทั้งหมด →','Shop all →')}</Link></div><div className="wix-feature-grid"><Link href="/product/CN-TP-002" className="wix-feature-photo"><Image src="/wix/featured.jpeg" alt={pick(lang,'เสื้อท่อลูกไม้ VENIU WENYU สีขาวดำ','VENIU WENYU black and white lace tube top')} width={900} height={1100} sizes="(min-width:800px) 55vw, 100vw"/></Link><div className="wix-feature-copy"><h2>VENIU WENYU</h2><h3>{pick(lang,'เสื้อท่อลูกไม้ สีขาวดำ','black and white lace tube top')}</h3>{featured&&<><p>{pick(lang,`1 วัน  ${featured.rental_1_day} บาท`,`1 day  ${featured.rental_1_day} THB`)}</p><p>{pick(lang,`3 วัน  ${featured.rental_3_day} บาท`,`3 days  ${featured.rental_3_day} THB`)}</p><p>{pick(lang,`5 วัน  ${featured.rental_5_day} บาท`,`5 days  ${featured.rental_5_day} THB`)}</p></>}<Link className="wix-button" href="/product/CN-TP-002">{pick(lang,'ดูเพิ่มเติม','Shop more')}</Link></div></div></section>
 <section className="wix-inspo-banner"><Image src="/wix/inspo-banner.jpeg" alt={pick(lang,'ไอเดียชุดเย็นสีเขียวเซจ','Sage green evening outfit inspiration')} fill sizes="100vw"/><div><h2>{pick(lang,'ดูไอเดียก่อนเช่า','Get the inspo before rent')}</h2><Link className="wix-outline" href="/inspo">{pick(lang,'ไอเดียแต่งตัว','Outfit inspo')}</Link></div></section>
 <section className="wix-inspiration"><div className="wix-section-title"><h2>{pick(lang,'ไอเดียแต่งตัว','Get the inspo')}</h2><Link className="wix-outline" href="/inspo">{pick(lang,'ดูรูปทั้งหมด →','See the pics →')}</Link></div><InspirationGallery lang={lang}/></section>
 <section className="wix-members"><div><h2>{pick(lang,'สมัครสมาชิก','Become a member')}</h2><p>{pick(lang,'ลด 10%  เข้าร่วมเพื่อรับสิทธิพิเศษและคอลเลกชันก่อนใคร','10% off  Join for exclusive access and secret drops.')}</p><Link href="/my-bookings" className="wix-outline">{pick(lang,'สมัครผ่าน LINE →','Join with LINE →')}</Link><p className="wix-small">{pick(lang,'สอบถามสิทธิ์ส่วนลดกับร้านก่อนยืนยันการจอง','Ask us about member discounts before you confirm your booking')}</p></div><StyleRequest lang={lang}/></section>
 </>;
}
