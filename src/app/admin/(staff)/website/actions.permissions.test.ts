import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { defaults, DESIGN_SLUG, parseDesign } from "@/lib/website/design";
let allowed = false;
let writes: Record<string, unknown>[] = [];
let uploads = 0;
let dbCreated = 0;
let failWrite = false;
mock.module("@/lib/auth/staff", { namedExports: { requireAdmin: async () => { if (!allowed) throw new Error("forbidden"); return { role: "admin" }; } } });
mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
mock.module("@/lib/supabase/server", { namedExports: { createSupabaseServerClient: async () => {
  dbCreated++;
  return { from: (table: string) => { assert.equal(table,"content_pages"); return { upsert: async (row: Record<string,unknown>) => { writes.push(row); return { error: failWrite ? { code: "42501" } : null }; } }; },
    storage: { from: (bucket: string) => { assert.equal(bucket,"product-images"); return {
      upload: async () => { uploads++; return { error: null }; },
      getPublicUrl: (path: string) => ({ data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/product-images/${path}` } }),
    }; } },
  };
} } });
const { saveWebsite } = await import("./actions.ts");
function form() { const f = new FormData(); for (const [k,v] of Object.entries(defaults)) f.set(k,v); return f; }
beforeEach(() => { allowed=false;writes=[];uploads=0;dbCreated=0;failWrite=false; });
test("direct action from non-admin is rejected before reading or writing database/storage", async () => {
  await assert.rejects(saveWebsite({},form()), /forbidden/); assert.equal(dbCreated,0);assert.equal(uploads,0);assert.equal(writes.length,0);
});
test("admin saves only the dedicated website content record and returns published design", async () => {
  allowed=true;const f=form();f.set("brand","Velabkk");const result=await saveWebsite({},f);
  assert.equal(result.ok,true);assert.equal(writes[0].slug,DESIGN_SLUG);
  assert.equal(JSON.parse(writes[0].body as string).brand,"Velabkk");assert.equal(result.design?.brand,"Velabkk");
});
test("blank/oversize content and CSS injection are rejected without writes", async () => {
  allowed=true;
  for(const [key,value] of [["brand"," "],["title","x".repeat(101)],["accent","red; background:url(https://evil.example)"]]) {
    const f=form();f.set(key,value);assert.equal((await saveWebsite({},f)).ok,undefined);
  }
  assert.equal(writes.length,0);
});
test("pretend image content and unsupported formats are not uploaded or published", async () => {
  allowed=true;
  for (const type of ["image/png","image/svg+xml"]) {
    const f=form();f.set("image",new File(["<svg onload=alert(1) />"],"image.png",{type}));
    assert.equal((await saveWebsite({},f)).ok,undefined);
  }
  assert.equal(uploads,0);assert.equal(writes.length,0);
});
test("a valid PNG is uploaded under a unique website path and retained for the next save", async () => {
  allowed=true;const f=form();f.set("image",new File([new Uint8Array([137,80,78,71,13,10,26,10,0])],"image.png",{type:"image/png"}));
  const result=await saveWebsite({},f);assert.equal(result.ok,true);assert.equal(uploads,1);
  assert.match(result.design!.heroImage,/product-images\/website\/.+\.png$/);
  const second=form();second.set("heroImage",result.design!.heroImage);assert.equal((await saveWebsite({},second)).design?.heroImage,result.design!.heroImage);
});
test("database errors do not report publication success", async () => {
  allowed=true;failWrite=true;assert.notEqual((await saveWebsite({},form())).ok,true);
});
test("untrusted stored CSS and executable URLs cannot enter public theme", () => {
  const d=parseDesign({accent:"url(javascript:alert(1))",heroImage:"javascript:alert(1)"});
  assert.equal(d.accent,defaults.accent);assert.equal(d.heroImage,"");
});

test("font and pattern injection is rejected before writes", async () => {
  allowed = true;
  for (const [key,value] of [["brandFont", "Arial; background:red"],["pattern","https://evil.example/a.svg"]]) {
    const f=form();f.set(key,value);assert.notEqual((await saveWebsite({},f)).ok,true);
  }
  assert.equal(writes.length,0);
});
test("selected fonts, palette and pattern survive save and public parsing", async () => {
  allowed=true;const f=form();f.set("brandFont","chewy");f.set("bodyFont","mali");f.set("pattern","waves");f.set("accent","#68002C");f.set("paper","#FFF8D5");
  const result=await saveWebsite({},f);assert.equal(result.ok,true);
  const published=parseDesign(JSON.parse(writes[0].body as string));
  assert.equal(published.brandFont,"chewy");assert.equal(published.bodyFont,"mali");assert.equal(published.pattern,"waves");assert.equal(published.accent,"#68002C");assert.equal(published.paper,"#FFF8D5");
});
