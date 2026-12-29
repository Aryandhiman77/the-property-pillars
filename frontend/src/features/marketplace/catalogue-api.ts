import "server-only";
import {cache} from "react";
import type {CatalogueEntry,CatalogueModule} from "@the-property-pillar/contracts";
import {collectCursorPages} from "@/lib/cursor-pages";
const base=(process.env.API_PROXY_TARGET??"http://127.0.0.1:4000").replace(/\/+$/,"");
export const publicCatalogueEntry=cache(async(module:CatalogueModule,id:string,locale:string):Promise<CatalogueEntry|null>=>{
 const response=await fetch(base+"/api/v1/public/catalogue/"+encodeURIComponent(id)+"?"+new URLSearchParams({module,locale}),{cache:"no-store",signal:AbortSignal.timeout(12000)});
 if(response.status===404)return null;if(!response.ok)throw new Error("Category details are temporarily unavailable.");return (await response.json()).data;
});
export const publicCatalogueModule=cache(async(module:CatalogueModule,locale:string):Promise<CatalogueEntry[]>=>{
 return collectCursorPages<CatalogueEntry>(async cursor=>{const params=new URLSearchParams({module,locale,limit:"250",...(cursor?{cursor}:{})});const response=await fetch(base+"/api/v1/public/catalogue?"+params,{cache:"no-store",signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error("Categories are temporarily unavailable.");return (await response.json()).data;});
});
