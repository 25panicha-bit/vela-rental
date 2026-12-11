import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults, parseDesign, designStyle } from "./design";
import { fontChoices, contrastingInk } from "./options";
test("older saved designs gain font/color defaults without losing content",()=>{
 const d=parseDesign({brand:"Velabkk",accent:"#68002C"});assert.equal(d.brand,"Velabkk");assert.equal(d.brandFont,defaults.brandFont);assert.equal(d.paper,defaults.paper);assert.equal(d.accent,"#68002C");
});
test("only catalog font identifiers can enter CSS and fonts are scoped separately",()=>{
 const d=parseDesign({brandFont:"url(https://evil)",bodyFont:"mali",headingFont:"chewy"});assert.equal(d.brandFont,defaults.brandFont);
 const css=designStyle(d) as Record<string,unknown>;assert.equal(css["--font-vela-body"],"var(--font-choice-mali)");assert.equal(css["--font-vela-display"],"var(--font-choice-chewy)");
 assert.equal(new Set(fontChoices.map(f=>f.id)).size,fontChoices.length);
});
test("foreground picks remain readable on light and dark palette colors",()=>{assert.equal(contrastingInk("#FFF8D5"),"#171717");assert.equal(contrastingInk("#68002C"),"#ffffff");});
test("unknown pattern cannot insert arbitrary background CSS",()=>{const d=parseDesign({pattern:"url(javascript:alert(1))"});assert.equal(d.pattern,"paper");assert.equal(designStyle(d).backgroundImage,undefined);});
