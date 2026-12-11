'use client';
import {useState} from 'react';
import Link from 'next/link';
import ProductCard from '@/components/booking/ProductCard';
import {productPresentation,wixOrder} from '@/lib/website/wix-catalog';
import type {CatalogProduct} from '@/lib/availability/service';
import {occasions} from '@/lib/website/occasions';
type Category={code:string;name_th:string;name_en:string};
export default function CatalogBrowser({products,categories,category,look}:{products:CatalogProduct[];categories:Category[];category?:string;look?:string}){
 const [query,setQuery]=useState(''),[sort,setSort]=useState('recommended');
 const occasion=look?occasions[look]:undefined;
 const presentation=(p:CatalogProduct)=>{const gallery=p.product_images.filter(image=>image.sort_order>=0).sort((a,b)=>a.sort_order-b.sort_order).map(image=>image.image_url);const hidden=p.product_images.filter(image=>image.sort_order<0).map(image=>image.image_url);return productPresentation(p.product_code,p.product_name,p.main_image_url,gallery,hidden)};
 const filtered=products.filter(p=>(!category||p.category===category)&&(!occasion||occasion.codes.includes(p.product_code))&&`${presentation(p).name} ${p.brand} ${p.size}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==='price-low'?a.rental_1_day-b.rental_1_day:sort==='price-high'?b.rental_1_day-a.rental_1_day:sort==='name'?presentation(a).name.localeCompare(presentation(b).name):(wixOrder.indexOf(a.product_code)<0?999:wixOrder.indexOf(a.product_code))-(wixOrder.indexOf(b.product_code)<0?999:wixOrder.indexOf(b.product_code)));
 const chip=(href:string,label:string,active:boolean)=><Link key={href} href={href} aria-current={active?'page':undefined} className="vela-chip">{label}</Link>;
 return <>
  <div className="vela-catalog-top">
   <input aria-label="ค้นหาชุด" type="search" placeholder="ค้นหาชื่อชุด แบรนด์ ไซซ์" value={query} onChange={e=>setQuery(e.target.value)} className="vela-search"/>
   <nav className="vela-chips" aria-label="หมวดชุด">
    {chip('/shop','ทั้งหมด',!category&&!look)}
    {categories.filter(c=>products.some(p=>p.category===c.code)).map(c=>chip(`/shop?category=${c.code}`,c.name_th||c.name_en,category===c.code))}
    {Object.entries(occasions).map(([id,o])=>chip(`/shop?look=${id}`,o.title,look===id))}
   </nav>
   <div className="vela-catalog-bar">
    <span>{filtered.length} ชุด{occasion?` · ${occasion.title}`:''}</span>
    <label>เรียง <select value={sort} onChange={e=>setSort(e.target.value)}><option value="recommended">แนะนำ</option><option value="price-low">ราคาต่ำ → สูง</option><option value="price-high">ราคาสูง → ต่ำ</option><option value="name">ชื่อ A–Z</option></select></label>
   </div>
   <Link href="/find-by-date" className="vela-date-cta"><span>มีวันใช้ชุดแล้ว?</span><strong>เช็กวันว่างก่อน →</strong></Link>
  </div>
  {filtered.length?<div className="wix-product-grid">{filtered.map(p=><ProductCard key={p.id} href={`/product/${p.product_code}`} code={p.product_code} name={p.product_name} size={p.size} imageUrl={p.main_image_url} images={p.product_images} price={p.rental_1_day}/>)}</div>:<p className="py-12 text-center text-muted">ไม่พบชุดที่ตรงกับคำค้น ลองหมวดอื่นนะคะ</p>}
 </>;
}
