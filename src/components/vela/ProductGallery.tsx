'use client';
import {useState} from 'react';
import Image from 'next/image';
export default function ProductGallery({images,name}:{images:string[];name:string}){
 const [index,setIndex]=useState(0);
 if(!images.length)return <div className="wix-product-photo"><div className="aspect-[3/4] flex items-center justify-center bg-white">ยังไม่มีรูปสินค้า</div></div>;
 return <div className="wix-product-photo"><Image src={images[index]} alt={name} width={1000} height={1300} priority sizes="(min-width:800px) 55vw, 95vw"/>{images.length>1&&<div className="wix-product-thumbs">{images.map((src,i)=><button key={src} type="button" aria-label={`View image ${i+1}`} aria-pressed={i===index} onClick={()=>setIndex(i)}><Image src={src} alt="" width={80} height={100}/></button>)}</div>}</div>;
}
