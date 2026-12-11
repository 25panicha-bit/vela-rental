import InspirationGallery from '@/components/vela/InspirationGallery';
import Link from 'next/link';
export const metadata={title:'Outfit inspiration'};
export default function Page(){return <><h1 className="wix-policy-title">GET THE INSPO</h1><section className="wix-inspiration"><p className="mb-8">Get the inspo before rent — find your next favorite look.</p><InspirationGallery/><Link href="/shop" className="wix-button mt-8">Rent the look →</Link></section></>}
