'use client';
import {useEffect,useRef,useState} from 'react';
import Image from 'next/image';
import {inspirationImages} from '@/lib/website/wix-catalog';
import {pick, type Lang} from '@/lib/i18n/labels';
export default function InspirationGallery({lang = 'th'}: {lang?: Lang}){
 const [index,setIndex]=useState<number|null>(null); const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(index!==null)dialog.current?.showModal();else dialog.current?.close()},[index]);
 return <><div className="wix-inspo-grid">{inspirationImages.map((src,i)=><button type="button" key={src} aria-label={pick(lang,`เปิดรูปไอเดียที่ ${i+1}`,`Open outfit inspiration ${i+1}`)} onClick={()=>setIndex(i)}><Image src={src} alt={pick(lang,`ไอเดียแต่งตัว Vela ${i+1}`,`Vela outfit inspiration ${i+1}`)} width={600} height={800} sizes="(min-width:900px) 25vw, 50vw"/></button>)}</div><dialog ref={dialog} className="wix-lightbox" onCancel={()=>setIndex(null)} onClick={e=>{if(e.target===e.currentTarget)setIndex(null)}}><button type="button" className="wix-lightbox-close" aria-label={pick(lang,"ปิดรูป","Close image")} onClick={()=>setIndex(null)}>✕</button>{index!==null&&<><Image src={inspirationImages[index]} alt={pick(lang,`ไอเดียแต่งตัว ${index+1}`,`Outfit inspiration ${index+1}`)} width={1000} height={1300}/><div className="wix-lightbox-controls"><button onClick={()=>setIndex((index+7)%8)} aria-label={pick(lang,"รูปก่อนหน้า","Previous image")}>←</button><span>{index+1} / 8</span><button onClick={()=>setIndex((index+1)%8)} aria-label={pick(lang,"รูปถัดไป","Next image")}>→</button></div></>}</dialog></>;
}
