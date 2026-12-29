type Identified = {id:string|number};
/** Canonicalise cache identity only. Browser URLs and request parameters stay unchanged. */
export function listingRequestKey(path:string){
  const fragment=path.indexOf("#"),request=fragment<0?path:path.slice(0,fragment),separator=request.indexOf("?");
  if(separator<0)return request;
  const params=new URLSearchParams(request.slice(separator+1));params.sort();
  return request.slice(0,separator)+(params.size?"?"+params.toString():"");
}
const identified=(value:unknown):value is Identified=>Boolean(value&&typeof value==='object'&&'id' in value&&(typeof value.id==='string'||typeof value.id==='number'));

/** Reuse unchanged JSON branches, including rows whose position changed. Never mutate React data. */
export function shareListingData<T>(previous:T|undefined,next:T):T {
  if(Object.is(previous,next))return previous as T;
  if(Array.isArray(next)&&Array.isArray(previous)){
    const byId=previous.every(identified)&&next.every(identified)?new Map(previous.map(value=>[value.id,value])):undefined;
    const keyed=byId?.size===previous.length?byId:undefined;
    const items=next.map((value,index)=>shareListingData(keyed&&identified(value)?keyed.get(value.id):previous[index],value));
    return (previous.length===items.length&&items.every((value,index)=>Object.is(value,previous[index]))?previous:items) as T;
  }
  if(next&&previous&&typeof next==='object'&&typeof previous==='object'&&!Array.isArray(next)&&!Array.isArray(previous)&&Object.getPrototypeOf(next)===Object.prototype&&Object.getPrototypeOf(previous)===Object.prototype){
    const old=previous as Record<string,unknown>,fresh=next as Record<string,unknown>,keys=Object.keys(fresh);
    const entries=keys.map(key=>[key,shareListingData(old[key],fresh[key])] as const);
    return (keys.length===Object.keys(old).length&&entries.every(([key,value])=>Object.hasOwn(old,key)&&Object.is(value,old[key]))?previous:Object.fromEntries(entries)) as T;
  }
  return next;
}

export type ListingQuerySnapshot<T>={data?:T;error?:Error};
const empty:ListingQuerySnapshot<never>={};
type Entry={snapshot:ListingQuerySnapshot<unknown>;updatedAt:number;generation:number;load?:()=>Promise<unknown>;pending?:Promise<unknown>;listeners:Set<()=>void>};
export class ListingQueryCache {
  private entries=new Map<string,Entry>();
  constructor(private maximum=100,private now=Date.now){}
  snapshot<T>(key:string):ListingQuerySnapshot<T>{return (this.entries.get(key)?.snapshot??empty) as ListingQuerySnapshot<T>;}
  private entry(key:string){let entry=this.entries.get(key);if(!entry){entry={snapshot:empty,updatedAt:0,generation:0,listeners:new Set()};this.entries.set(key,entry);}return entry;}
  subscribe(key:string,listener:()=>void){const entry=this.entry(key);entry.listeners.add(listener);return()=>{entry.listeners.delete(listener);this.prune();};}
  private prune(){for(const [key,entry] of this.entries){if(this.entries.size<=this.maximum)break;if(!entry.pending&&!entry.listeners.size)this.entries.delete(key);}}
  async fetch<T>(key:string,load:()=>Promise<T>,{force=false,maxAge=30_000}:{force?:boolean;maxAge?:number}={}):Promise<T>{
    const entry=this.entry(key);entry.load=load;this.entries.delete(key);this.entries.set(key,entry);
    if(entry.pending)return entry.pending as Promise<T>;
    if(!force&&entry.snapshot.data!==undefined&&this.now()-entry.updatedAt<maxAge)return entry.snapshot.data as T;
    const generation=entry.generation;
    const pending=Promise.resolve().then(load).then(result=>{
      if(generation!==entry.generation)return result;
      const data=shareListingData(entry.snapshot.data,result);entry.updatedAt=this.now();
      if(data!==entry.snapshot.data||entry.snapshot.error){entry.snapshot={data};for(const listener of entry.listeners)listener();}
      return data as T;
    },failure=>{const error=failure instanceof Error?failure:new Error('Unable to load listings.');if(generation===entry.generation){entry.snapshot={...entry.snapshot,error};for(const listener of entry.listeners)listener();}throw error;}).finally(()=>{entry.pending=undefined;if(generation!==entry.generation&&entry.listeners.size&&entry.load)void this.fetch(key,entry.load,{force:true}).catch(()=>{});this.prune();});
    entry.pending=pending;return pending;
  }
  invalidate(matches:(key:string)=>boolean){for(const [key,entry] of [...this.entries])if(matches(key)){entry.generation++;entry.updatedAt=-Infinity;if(!entry.pending&&entry.listeners.size&&entry.load)void this.fetch(key,entry.load,{force:true}).catch(()=>{});}}
}
export const listingQueryCache=new ListingQueryCache();
export const emptyListingQuerySnapshot=empty;

export function invalidateChangedListings(path:string,method?:string){
  if(!method||method==='GET')return;
  const collection=path.match(/^\/workspace\/(properties|materialProducts|dealerProfiles|serviceProfiles|workerProfiles|jobs)(?:\/|$)/)?.[1];
  const directories={properties:'properties',materialProducts:'materials',dealerProfiles:'dealers',serviceProfiles:'professionals',workerProfiles:'workers',jobs:'jobs'} as const;
  const directory=collection?directories[collection as keyof typeof directories]:undefined;
  if(directory)listingQueryCache.invalidate(key=>key.includes('/public/'+directory)||key.includes('/public/listing-profiles/')||key.includes('/public/featured-accounts')||key.includes('/public/top-builders'));
  else if(/^\/builder-projects(?:\/|$)/.test(path))listingQueryCache.invalidate(key=>/\/public\/(?:new-projects|projects|properties|builders|top-builders|featured-accounts)(?:[/?]|$)/.test(key));
  else if(/^\/skilled-worker-services\/[^/]+\/(?:accept|cancel|complete|review)$/.test(path))listingQueryCache.invalidate(key=>key.includes('/public/workers')||key.includes('/public/listing-profiles/')||key.includes('/public/featured-accounts'));
  else if(/^\/(?:profiles\/masters|material-catalog\/categories\/import)(?:\/|$)/.test(path))listingQueryCache.invalidate(key=>key.includes('/public/')||key.includes('/catalogue/options')||key.includes('/profiles/masters')||key.includes('/material-catalog/'));
  else if(/^\/(?:profiles\/me|account\/profile)(?:\/|$)/.test(path)||/^\/public\/listing-profiles\/[^/]+\/reviews(?:\?|$)/.test(path))listingQueryCache.invalidate(key=>/\/public\/(?:listing-profiles|featured-accounts|top-builders|materials\/suppliers|dealers|builders|new-projects|professionals|workers)(?:[/?]|$)/.test(key));
}
