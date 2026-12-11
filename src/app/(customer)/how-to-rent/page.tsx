import {rentalSteps} from '@/lib/website/store-pages';
import Link from 'next/link';
export const metadata={title:'How to rent & Rent Rules'};
export default function Page(){return <><h1 className="wix-policy-title">How to rent &amp; Rent Rules</h1><div className="px-[4%] pt-8"><h2 className="text-4xl font-bold">How to rent</h2></div><div className="wix-how-grid">{rentalSteps.map(([title,text])=><article key={title} className="wix-how-card"><h2>{title}</h2><p>{text}</p></article>)}</div><div className="wix-policy-body"><Link href="/rental-rules" className="wix-outline">Rental Rules →</Link> <Link href="/shop" className="wix-button">Find your look →</Link></div></>}
