export const fontChoices = [
  {id:"onest",name:"Onest",group:"bold",family:"var(--font-choice-onest)"},
  {id:"instrument",name:"Instrument Sans",group:"sans",family:"var(--font-choice-instrument)"},
  {"id": "pinyon", "name": "Pinyon Script", "group": "script", "family": "var(--font-choice-pinyon)"},
  {"id": "playfair", "name": "Playfair Display", "group": "serif", "family": "var(--font-choice-playfair)"},
  {"id": "ibm", "name": "IBM Plex Sans Thai Looped", "group": "thai", "family": "var(--font-choice-ibm)"},
  {"id": "sriracha", "name": "Sriracha", "group": "thai", "family": "var(--font-choice-sriracha)"},
  {"id": "courier", "name": "Courier Prime", "group": "mono", "family": "var(--font-choice-courier)"},
  {"id": "archivo", "name": "Archivo Black", "group": "bold", "family": "var(--font-choice-archivo)"},
  {"id": "sarina", "name": "Sarina", "group": "script", "family": "var(--font-choice-sarina)"},
  {"id": "yellowtail", "name": "Yellowtail", "group": "script", "family": "var(--font-choice-yellowtail)"},
  {"id": "charm", "name": "Charm", "group": "thai", "family": "var(--font-choice-charm)"},
  {"id": "crafty", "name": "Crafty Girls", "group": "hand", "family": "var(--font-choice-crafty)"},
  {"id": "dafoe", "name": "Mr Dafoe", "group": "script", "family": "var(--font-choice-dafoe)"},
  {"id": "marck", "name": "Marck Script", "group": "script", "family": "var(--font-choice-marck)"},
  {"id": "caveat", "name": "Caveat", "group": "hand", "family": "var(--font-choice-caveat)"},
  {"id": "patrick", "name": "Patrick Hand", "group": "hand", "family": "var(--font-choice-patrick)"},
  {"id": "delius", "name": "Delius", "group": "hand", "family": "var(--font-choice-delius)"},
  {"id": "schoolbell", "name": "Schoolbell", "group": "hand", "family": "var(--font-choice-schoolbell)"},
  {"id": "chewy", "name": "Chewy", "group": "bold", "family": "var(--font-choice-chewy)"},
  {"id": "gaegu", "name": "Gaegu", "group": "hand", "family": "var(--font-choice-gaegu)"},
  {"id": "bungee", "name": "Bungee", "group": "bold", "family": "var(--font-choice-bungee)"},
  {"id": "bungee-shade", "name": "Bungee Shade", "group": "outline", "family": "var(--font-choice-bungee-shade)"},
  {"id": "mali", "name": "Mali", "group": "thai", "family": "var(--font-choice-mali)"},
  {"id": "itim", "name": "Itim", "group": "thai", "family": "var(--font-choice-itim)"},
  {"id": "bai", "name": "Bai Jamjuree", "group": "thai", "family": "var(--font-choice-bai)"},
  {"id": "sarabun", "name": "Sarabun", "group": "thai", "family": "var(--font-choice-sarabun)"},
  {"id": "noto-serif", "name": "Noto Serif Thai", "group": "thai", "family": "var(--font-choice-noto-serif)"},
 ] as const;
export const fontGroups: Record<string,string> = { sans: "เรียบง่าย", script: "ตัวเขียน", serif: "เรียบหรู", thai: "รองรับไทย", hand: "ลายมือ", bold: "ตัวหนาสนุก", outline: "ตัวเส้น / เงา", mono: "พิมพ์ดีด" };
export const referenceFonts = ["Prickly Pear", "Bungalow", "Special Moment", "Hangout", "Chillink", "Candice", "True North", "Vintage Moon", "Lambada", "Pony Club", "Spiro", "Jimmy Script", "Railey", "Harlow Solid", "Genty"];
export function fontFamily(id: string) {
  return fontChoices.find(f => f.id === id)?.family ?? fontChoices[0].family;
}
export const fontFields = ["brandFont", "headingFont", "scriptFont", "bodyFont", "handFont", "typeFont"] as const;
export const fontDefaults = { brandFont: "pinyon", headingFont: "playfair", scriptFont: "pinyon", bodyFont: "ibm", handFont: "sriracha", typeFont: "courier" };
export const colorFields = ["accent", "header", "background", "paper", "ink", "detail"] as const;
export const patterns = [ {id:"paper",name:"กระดาษเรียบ"}, {id:"fine-stripes",name:"ริ้วเส้นเล็ก"}, {id:"wide-stripes",name:"ริ้วสลับสี"}, {id:"gingham",name:"ตารางกิงแฮม"}, {id:"dots",name:"จุดเล็ก"}, {id:"waves",name:"ริ้วคลื่น"} ];
export const palettes = [
 {name:"Vela · Wix design",colors:["#6a0610","#311d1f","#fffbed","#ffffff","#6a0610","#f3dede"],swatches:["#6a0610","#d5718c","#311d1f","#f3dede","#ffffff"]},
  {name:"Vela เดิม", colors:["#a3182c","#7f9dc4","#f6efe1","#fcf8ef","#2f2a26","#f5d6dc"],swatches:["#a3182c","#7f9dc4","#f6efe1","#f5d6dc"]},
  {name:"Tangerine · Butter · Blush", colors:["#E36888","#6698CC","#F2D88F","#FFF8D5","#441910","#F08C21"],swatches:["#F08C21","#F2D88F","#E36888","#B9D0D8","#6698CC","#B4B534"]},
  {name:"Matcha · Sky", colors:["#F08C21","#B4B534","#B9D0D8","#F2D88F","#441910","#E36888"],swatches:["#B4B534","#B9D0D8","#F2D88F","#F08C21","#E36888","#6698CC"]},
  {name:"Faded Rose · Dried Plum", colors:["#6E1E3B","#EAB0C8","#F7F6D7","#F7F6D7","#6E1E3B","#C9D863"],swatches:["#EAB0C8","#6E1E3B","#C9D863","#F7F6D7"]},
  {name:"Sea Pink · Beet Red", colors:["#68002C","#A6C9DD","#FFF8D5","#FFF8D5","#441910","#E098AC"],swatches:["#E098AC","#68002C","#A6C9DD","#FFF8D5","#441910"]},
];
export const referenceColors = Array.from(new Set(palettes.flatMap(p => p.swatches)));
export function contrastingInk(hex: string) {
 const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=0.04045?n/12.92:Math.pow((n+0.055)/1.055,2.4));
 const l=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
 return (l+.05)/.05 > 1.05/(l+.05) ? "#171717" : "#ffffff";
}
