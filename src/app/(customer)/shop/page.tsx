import {Suspense} from 'react';
import CatalogBrowser from '@/components/vela/CatalogBrowser';
import {listCatalog} from '@/lib/availability/service';
export const metadata={title:'All Products'};
export default function ShopPage({searchParams}:PageProps<'/shop'>){return <section className="wix-shop"><h1>ชุดทั้งหมด</h1><Suspense fallback={<p>กำลังโหลดชุด…</p>}><Catalog searchParams={searchParams}/></Suspense></section>}
async function Catalog({searchParams}:Pick<PageProps<'/shop'>,'searchParams'>){const sp=await searchParams;const {products,categories}=await listCatalog();const category=typeof sp.category==='string'?sp.category.toUpperCase():undefined;const look=typeof sp.look==='string'?sp.look:undefined;return <CatalogBrowser key={`${category}-${look}`} products={products} categories={categories} category={category} look={look}/>;}
