import type {DirectoryKey} from '@/config/marketplace';
import {readDealerSearch} from '../home/dealer-search-params';
import {readMaterialSearch} from '../home/material-search-params';
import {readPropertySearch} from '../home/property-search-params';

export type DirectoryNavigation={city:string;keyword:string;country:string;intent:string;category:string;propertyType:string;filters:string;page:number;sort:string;grid:boolean};
/** Navigation may add defaults, but every selected value must reach the target. */
export function navigationSearchMatches(current:URLSearchParams,target:URLSearchParams){
 return [...new Set(target.keys())].every(key=>{const actual=current.getAll(key).sort(),expected=target.getAll(key).sort();return actual.length===expected.length&&actual.every((value,index)=>value===expected[index]);});
}
export function directoryNavigationMatches(current:DirectoryNavigation,next:DirectoryNavigation){
 return (Object.keys(next) as (keyof DirectoryNavigation)[]).every(key=>current[key]===next[key]);
}
/** Existing controls may update their own URL or default-location hints, never a new explicit search. */
export function canSyncDirectoryUrl(owned:string,incoming:string){
 const controls=(search:string)=>{const params=new URLSearchParams(search);for(const key of ["nearCity","nearCounty","nearState","nearCountry","nearArea","nearCityId","view"])params.delete(key);params.sort();return params.toString();};
 return owned===incoming||controls(owned)===controls(incoming);
}
/** The URL wins over stale RSC props when returning to a client-paginated listing. */
export function readDirectoryNavigation(kind:DirectoryKey,fallback:DirectoryNavigation,search?:string):DirectoryNavigation{
 if(search===undefined)return fallback;
 const params=new URLSearchParams(search),query:Record<string,string|string[]>={};
 for(const key of new Set(params.keys())){const values=params.getAll(key);query[key]=values.length>1?values:values[0];}
 const requested=Number(params.get('page')),category=params.get('category')?.slice(0,100)??'';
 const sorts=kind==='dealers'?['match','newest','name','listings','experience']:['match','newest','price-low','price-high',...(kind==='properties'?['area-low','area-high']:[])];
 return {city:kind==='dealers'?'':params.get('city')?.slice(0,120)??'',keyword:params.get('q')?.slice(0,120)??'',country:kind==='dealers'?'':params.get('country')??'',intent:kind==='dealers'?'':params.get('intent')??'',category,propertyType:params.get('type')?.slice(0,80)??'',filters:kind==='dealers'?readDealerSearch(query):kind==='materials'?readMaterialSearch(query):readPropertySearch(query),page:Number.isSafeInteger(requested)&&requested>0?Math.min(10_000,requested):1,sort:sorts.includes(params.get('sort')??'')?params.get('sort')!:'match',grid:params.get('view')!=='list'};
}
