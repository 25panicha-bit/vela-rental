import type { Metadata } from "next";
import { Onest, Instrument_Sans, Pinyon_Script, Playfair_Display, IBM_Plex_Sans_Thai_Looped, Sriracha, Courier_Prime, Archivo_Black, Sarina, Yellowtail, Charm, Crafty_Girls, Mr_Dafoe, Marck_Script, Caveat, Patrick_Hand, Delius, Schoolbell, Chewy, Gaegu, Bungee, Bungee_Shade, Mali, Itim, Bai_Jamjuree, Sarabun, Noto_Serif_Thai } from "next/font/google";
import "./globals.css";
const font0 = Pinyon_Script({subsets: ["latin"], variable: "--font-choice-pinyon", preload: false, display: "swap", weight: "400"});
const font1 = Playfair_Display({subsets: ["latin"], variable: "--font-choice-playfair", preload: false, display: "swap", style: ["normal", "italic"]});
const font2 = IBM_Plex_Sans_Thai_Looped({subsets: ["thai", "latin"], variable: "--font-choice-ibm", preload: false, display: "swap", weight: ["400", "500", "600"]});
const font3 = Sriracha({subsets: ["thai", "latin"], variable: "--font-choice-sriracha", preload: false, display: "swap", weight: "400"});
const font4 = Courier_Prime({subsets: ["latin"], variable: "--font-choice-courier", preload: false, display: "swap", weight: ["400", "700"]});
const font5 = Archivo_Black({subsets: ["latin"], variable: "--font-choice-archivo", preload: false, display: "swap", weight: "400"});
const font6 = Sarina({subsets: ["latin"], variable: "--font-choice-sarina", preload: false, display: "swap", weight: "400"});
const font7 = Yellowtail({subsets: ["latin"], variable: "--font-choice-yellowtail", preload: false, display: "swap", weight: "400"});
const font8 = Charm({subsets: ["thai", "latin"], variable: "--font-choice-charm", preload: false, display: "swap", weight: ["400", "700"]});
const font9 = Crafty_Girls({subsets: ["latin"], variable: "--font-choice-crafty", preload: false, display: "swap", weight: "400"});
const font10 = Mr_Dafoe({subsets: ["latin"], variable: "--font-choice-dafoe", preload: false, display: "swap", weight: "400"});
const font11 = Marck_Script({subsets: ["latin"], variable: "--font-choice-marck", preload: false, display: "swap", weight: "400"});
const font12 = Caveat({subsets: ["latin"], variable: "--font-choice-caveat", preload: false, display: "swap"});
const font13 = Patrick_Hand({subsets: ["latin"], variable: "--font-choice-patrick", preload: false, display: "swap", weight: "400"});
const font14 = Delius({subsets: ["latin"], variable: "--font-choice-delius", preload: false, display: "swap", weight: "400"});
const font15 = Schoolbell({subsets: ["latin"], variable: "--font-choice-schoolbell", preload: false, display: "swap", weight: "400"});
const font16 = Chewy({subsets: ["latin"], variable: "--font-choice-chewy", preload: false, display: "swap", weight: "400"});
const font17 = Gaegu({subsets: ["latin"], variable: "--font-choice-gaegu", preload: false, display: "swap", weight: ["400", "700"]});
const font18 = Bungee({subsets: ["latin"], variable: "--font-choice-bungee", preload: false, display: "swap", weight: "400"});
const font19 = Bungee_Shade({subsets: ["latin"], variable: "--font-choice-bungee-shade", preload: false, display: "swap", weight: "400"});
const font20 = Mali({subsets: ["thai", "latin"], variable: "--font-choice-mali", preload: false, display: "swap", weight: ["400", "500", "600"]});
const font21 = Itim({subsets: ["thai", "latin"], variable: "--font-choice-itim", preload: false, display: "swap", weight: "400"});
const font22 = Bai_Jamjuree({subsets: ["thai", "latin"], variable: "--font-choice-bai", preload: false, display: "swap", weight: ["400", "500", "600"]});
const font23 = Sarabun({subsets: ["thai", "latin"], variable: "--font-choice-sarabun", preload: false, display: "swap", weight: ["400", "500", "600"]});
const font24 = Noto_Serif_Thai({subsets: ["thai", "latin"], variable: "--font-choice-noto-serif", preload: false, display: "swap"});

const onest = Onest({subsets:["latin"],variable:"--font-choice-onest",display:"swap"});
const instrument = Instrument_Sans({subsets:["latin"],variable:"--font-choice-instrument",display:"swap"});

export const metadata: Metadata = {
  title: { default: "Vela Wardrobe", template: "%s · Vela Wardrobe" },
  description: "เช่าชุดสวย ใส่แล้วส่งคืน — Vela Wardrobe BKK",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="th"
      className={`${onest.variable} ${instrument.variable} ${font0.variable} ${font1.variable} ${font2.variable} ${font3.variable} ${font4.variable} ${font5.variable} ${font6.variable} ${font7.variable} ${font8.variable} ${font9.variable} ${font10.variable} ${font11.variable} ${font12.variable} ${font13.variable} ${font14.variable} ${font15.variable} ${font16.variable} ${font17.variable} ${font18.variable} ${font19.variable} ${font20.variable} ${font21.variable} ${font22.variable} ${font23.variable} ${font24.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
