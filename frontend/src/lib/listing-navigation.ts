type Entry={id:string;url:string};
type Position={y?:number;anchor?:{id:string;occurrence:number;top:number};rails?:Record<string,number>};
const field='__tppListingEntry',storage='tpp-listing-positions-v1';
export const listingNavigationEvent='tpp:listing-navigation';
const positions=new Map<string,Position>();let loaded=false,persistTimer:ReturnType<typeof setTimeout>|undefined;
const url=()=>window.location.pathname+window.location.search;
function readPositions(){if(loaded||typeof window==='undefined')return;loaded=true;try{const stored=JSON.parse(sessionStorage.getItem(storage)||'[]');if(Array.isArray(stored))for(const [key,value] of stored.slice(-60))if(typeof key==='string'&&value&&typeof value==='object')positions.set(key,value);}catch{}}
export function flushListingPositions(){if(typeof window==='undefined')return;clearTimeout(persistTimer);try{sessionStorage.setItem(storage,JSON.stringify([...positions].slice(-60)));}catch{}}
function remember(id:string,value:Position){readPositions();positions.delete(id);positions.set(id,value);while(positions.size>60)positions.delete(positions.keys().next().value!);clearTimeout(persistTimer);persistTimer=setTimeout(flushListingPositions,250);}
export function currentListingEntry():Entry{
  const current=window.history.state?.[field] as Entry|undefined;
  if(current?.id&&current.url===url())return current;
  const entry={id:typeof crypto.randomUUID==='function'?crypto.randomUUID():String(Date.now())+Math.random(),url:url()};
  window.history.replaceState({...window.history.state,[field]:entry},'');return entry;
}
export function listingPosition(id:string){readPositions();return positions.get(id);}
export function saveListingPosition(id:string,next:Position){remember(id,{...listingPosition(id),...next});}
export function captureListingPosition(entry=currentListingEntry()){
  if(entry.url!==url())return;
  let anchor:Position['anchor'];const occurrences=new Map<string,number>();
  for(const element of document.querySelectorAll<HTMLElement>('[data-listing-id]')){const id=element.dataset.listingId!;const occurrence=occurrences.get(id)??0;occurrences.set(id,occurrence+1);const box=element.getBoundingClientRect();if(box.bottom>150&&box.top<innerHeight&&box.right>0&&box.left<innerWidth){anchor={id,occurrence,top:box.top};break;}}
  saveListingPosition(entry.id,{y:window.scrollY,anchor});
}
function externalState(){const state={...window.history.state};delete state.__NA;delete state._N;return state;}
export function replaceListingUrl(next:URL){const entry=currentListingEntry();window.history.replaceState({...externalState(),[field]:{...entry,url:next.pathname+next.search}},'',next);window.dispatchEvent(new Event(listingNavigationEvent));}
export function pushListingUrl(next:URL){captureListingPosition();flushListingPositions();const entry={id:crypto.randomUUID(),url:next.pathname+next.search};window.history.pushState({...externalState(),[field]:entry},'',next);window.dispatchEvent(new Event(listingNavigationEvent));}
export function railPosition(key:string){const entry=currentListingEntry();const value=listingPosition(entry.id)?.rails?.[key];return typeof value==='number'&&Number.isFinite(value)?value:0;}
export function saveRailPosition(key:string,offset:number){const entry=currentListingEntry();saveListingPosition(entry.id,{rails:{...listingPosition(entry.id)?.rails,[key]:offset}});}
