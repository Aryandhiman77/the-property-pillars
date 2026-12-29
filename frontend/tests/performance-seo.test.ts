import assert from "node:assert/strict";
import {test} from "node:test";
import {ListingQueryCache,listingQueryCache,listingRequestKey,invalidateChangedListings} from "../src/lib/listing-query-cache";
import {collectCursorPages} from "../src/lib/cursor-pages";
import {directorySeo} from "../src/features/marketplace/directory-seo";
import {marketplaceMetadata} from "../src/features/marketplace/metadata";
import sitemap from "../src/app/sitemap";
import {discoveryMarkets} from "../src/config/discovery";

test("equivalent request keys deduplicate without rewriting paths or conflating repeated filters/viewers/pages",async()=>{
  const raw="/public/materials/search?mBrand=ACC&mBrand=UltraTech&page=2&q=cement%20bag",other="/public/materials/search?q=cement+bag&page=2&mBrand=ACC&mBrand=UltraTech";
  assert.equal(listingRequestKey(raw),listingRequestKey(other));assert(raw.includes("%20"));
  const parsed=new URLSearchParams(listingRequestKey(raw).split("?")[1]);assert.deepEqual(parsed.getAll("mBrand"),["ACC","UltraTech"]);
  assert.notEqual(listingRequestKey(raw),listingRequestKey(raw.replace("page=2","page=3")));
  assert.notEqual(listingRequestKey("/public/jobs?q=a%2Bb"),listingRequestKey("/public/jobs?q=a+b"));
  let calls=0;const cache=new ListingQueryCache(),load=async()=>{calls++;return {items:[{id:"item"}]};};
  await Promise.all([cache.fetch("guest|"+listingRequestKey(raw),load),cache.fetch("guest|"+listingRequestKey(other),load)]);assert.equal(calls,1);
  await cache.fetch("member|"+listingRequestKey(raw),load);assert.equal(calls,2);
});

test("late search responses cannot replace a newer query snapshot",async()=>{
  const cache=new ListingQueryCache();let complete!:(value:{id:string}[])=>void;
  const old=cache.fetch("guest|/public/properties?q=old",()=>new Promise<{id:string}[]>(resolve=>{complete=resolve;}));
  await cache.fetch("guest|/public/properties?q=new",async()=>[{id:"new"}]);complete([{id:"old"}]);await old;
  assert.deepEqual(cache.snapshot("guest|/public/properties?q=new").data,[{id:"new"}]);
});

test("builder/project mutations invalidate related public results while unrelated jobs stay cached",async()=>{
  const prefix="seo-performance|",paths=["/public/builders?country=IN","/public/new-projects?page=1","/public/properties/search?intent=SALE","/public/jobs/search"],counts=new Map<string,number>(),stops:ReturnType<typeof listingQueryCache.subscribe>[]=[];
  const load=(path:string)=>async()=>{counts.set(path,(counts.get(path)??0)+1);return [{id:path,version:counts.get(path)}];};
  try{
    for(const path of paths){stops.push(listingQueryCache.subscribe(prefix+path,()=>{}));await listingQueryCache.fetch(prefix+path,load(path));}
    invalidateChangedListings("/builder-projects/project-fixture/status","PATCH");
    await Promise.all(paths.map(path=>listingQueryCache.fetch(prefix+path,load(path))));
    assert.deepEqual(paths.map(path=>counts.get(path)),[2,2,2,1]);
    invalidateChangedListings("/profiles/me","PATCH");await Promise.all(paths.map(path=>listingQueryCache.fetch(prefix+path,load(path))));
    assert.deepEqual(paths.map(path=>counts.get(path)),[3,3,2,1]);
  }finally{stops.forEach(stop=>stop());}
});

test("cursor pagination includes inventory beyond 250, deduplicates IDs and fails boundedly on loops/errors",async()=>{
  const rows=Array.from({length:301},(_,id)=>({id:String(id)})),cursors:(string|null)[]=[];
  const result=await collectCursorPages(async cursor=>{cursors.push(cursor);return cursor?{items:[rows[249]!,...rows.slice(250)],next:null}:{items:rows.slice(0,250),next:"after-249"};});
  assert.equal(result.length,301);assert.deepEqual(cursors,[null,"after-249"]);
  let calls=0;await assert.rejects(collectCursorPages(async()=>{calls++;return {items:[{id:"one"}],next:"repeat"};}),/Refresh/);assert.equal(calls,2);
  await assert.rejects(collectCursorPages(async cursor=>{if(cursor)throw Error("Unavailable");return {items:[{id:"one"}],next:"next"};}),/Unavailable/);
});

test("directory canonical policy retains functional/repeated parameters and localized paths",()=>{
  const place=JSON.stringify({kind:"city",value:"Ambala",context:"Haryana",country:"IN"});
  const seo=directorySeo("properties",{view:"list",sort:"match",page:"1",utm_source:"test",city:"Ambala",intent:"SALE",minPrice:"0",place:[place,place],custom:"keep"},"hi");
  const canonical=new URL(seo.alternates!.canonical,"https://example.invalid");assert.equal(canonical.pathname,"/hi/properties");
  assert.deepEqual(canonical.searchParams.getAll("place"),[place,place]);assert.equal(canonical.searchParams.get("custom"),"keep");assert.equal(canonical.searchParams.get("minPrice"),"0");
  for(const key of ["view","sort","page","utm_source"])assert(!canonical.searchParams.has(key));assert.deepEqual(seo.robots,{index:false,follow:true});
  const page=directorySeo("properties",{page:"2",sort:"price-low",city:"Ambala"},"en");assert(page.alternates!.canonical.includes("page=2"));assert(page.alternates!.canonical.includes("sort=price-low"));assert.equal(page.robots,undefined);
  assert.deepEqual(directorySeo("finance-services",{view:"list"},"hi"),{});
  const metadata=marketplaceMetadata("properties",{intent:"SALE",city:"Ambala"});assert.deepEqual(metadata.title,{absolute:"Homes for sale in Ambala – The Property Pillar"});assert.equal(metadata.description,"Homes for sale in Ambala. Explore listings and connect with relevant businesses on The Property Pillar.");
});

test("sitemap exhausts category cursors and retains stable URLs without duplicate entries",async()=>{
  const original=globalThis.fetch,calls:string[]=[];
  globalThis.fetch=(async input=>{
    const url=new URL(String(input)),catalogueModule=url.searchParams.get("module")!,cursor=url.searchParams.get("cursor");calls.push(catalogueModule+":"+(cursor||"first"));
    const length=catalogueModule==="properties"?300:1,start=cursor?250:0,items=Array.from({length:Math.min(250,length-start)},(_,i)=>({id:catalogueModule+"-"+(start+i),slug:"saved-slug-"+(start+i)}));
    return new Response(JSON.stringify({data:{items,next:length>250&&!cursor?"next-250":null}}),{headers:{"Content-Type":"application/json"}});
  }) as typeof fetch;
  try{
    const rows=await sitemap(),urls=rows.map(row=>row.url);assert.equal(urls.length,new Set(urls).size);assert(calls.includes("properties:next-250"));
    assert(urls.some(url=>url.endsWith("/categories/properties/properties-299/saved-slug-299")));
    for(const suffix of ["/properties","/buy/"+discoveryMarkets[0]!.slug,"/rent/"+discoveryMarkets[0]!.slug,"/categories/properties"])assert(urls.some(url=>url.endsWith(suffix)));
    assert(rows.find(row=>row.url.endsWith("/categories/properties/properties-299/saved-slug-299"))?.alternates?.languages?.hi);
  }finally{globalThis.fetch=original;}
});
