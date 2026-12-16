import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ListingQueryCache,shareListingData} from '../src/lib/listing-query-cache';
import {readDirectoryNavigation,type DirectoryNavigation} from '../src/features/marketplace/directory-navigation';

test('identical listing responses preserve the entire snapshot; one changed row preserves all other rows',()=>{
 const old={items:[{id:'a',title:'Cement',data:{price:350,photos:['a.webp']}},{id:'b',title:'Steel',data:{price:500,photos:['b.webp']}}],page:3,total:100};
 Object.freeze(old.items[0].data);Object.freeze(old.items[0]);Object.freeze(old.items);Object.freeze(old);
 assert.equal(shareListingData(old,structuredClone(old)),old);
 const fresh=structuredClone(old);fresh.items[1].data.price=550;const shared=shareListingData(old,fresh);
 assert.notEqual(shared,old);assert.equal(shared.items[0],old.items[0]);assert.notEqual(shared.items[1],old.items[1]);assert.equal(shared.items[1].data.photos,old.items[1].data.photos);assert.equal(old.items[1].data.price,500);
 const metadata=shareListingData(old,{...structuredClone(old),total:101});assert.equal(metadata.items,old.items);
});
test('reordering and removing records keep row identity without retaining removed data',()=>{
 const before:{id:string;data:{price:number;old?:boolean}}[]=[{id:'a',data:{price:1,old:true}},{id:'b',data:{price:2,old:true}}];
 const reordered=shareListingData(before,[structuredClone(before[1]),structuredClone(before[0])]);assert.equal(reordered[0],before[1]);assert.equal(reordered[1],before[0]);
 const after=shareListingData(before,[{id:'a',data:{price:1}}]);assert.equal(after.length,1);assert.equal(Object.hasOwn(after[0].data,'old'),false);assert.equal(before[0].data.old,true);
});
test('query cache deduplicates requests, skips fresh fetches and does not notify for identical data',async()=>{
 let now=100_000,calls=0,notifications=0;const cache=new ListingQueryCache(10,()=>now),key='guest|materials?page=3',load=async()=>{calls++;return {items:[{id:'a',data:{price:350}}]};};
 const unsubscribe=cache.subscribe(key,()=>notifications++);await Promise.all([cache.fetch(key,load),cache.fetch(key,load)]);assert.equal(calls,1);assert.equal(notifications,1);
 const snapshot=cache.snapshot(key);await cache.fetch(key,load);assert.equal(calls,1);now+=31_000;await cache.fetch(key,load);assert.equal(calls,2);assert.equal(notifications,1);assert.equal(cache.snapshot(key),snapshot);unsubscribe();
});
test('a refresh error retains usable data, and results remain isolated by query and viewer',async()=>{
 const cache=new ListingQueryCache();const before=await cache.fetch('buyer|page3',async()=>[{id:'a'}]);await cache.fetch('guest|page3',async()=>[{id:'b'}]);
 await assert.rejects(cache.fetch('buyer|page3',async()=>{throw Error('Offline');},{force:true}));assert.equal(cache.snapshot('buyer|page3').data,before);assert.deepEqual(cache.snapshot('guest|page3').data,[{id:'b'}]);
 await cache.fetch('buyer|page3',async()=>[{id:'a'}],{force:true});assert.equal(cache.snapshot('buyer|page3').data,before);assert.equal(cache.snapshot('buyer|page3').error,undefined);
});
test('content mutations invalidate only matching queries and an older in-flight response cannot overwrite the update',async()=>{
 const cache=new ListingQueryCache();let calls=0,resolve!:(value:{items:{id:string;price:number}[]})=>void;
 const load=async()=>{calls++;if(calls===2)return new Promise<{items:{id:string;price:number}[]}>(done=>{resolve=done;});return {items:[{id:'a',price:calls===1?1:3}]};};
 const stop=cache.subscribe('materials',()=>{});await cache.fetch('materials',load);await cache.fetch('properties',async()=>[{id:'p'}]);const unrelated=cache.snapshot('properties');
 const pending=cache.fetch('materials',load,{force:true});await Promise.resolve();cache.invalidate(key=>key==='materials');resolve({items:[{id:'a',price:2}]});await pending;await new Promise(done=>setTimeout(done,0));
 assert.equal(calls,3);assert.deepEqual(cache.snapshot('materials').data,{items:[{id:'a',price:3}]});assert.equal(cache.snapshot('properties'),unrelated);stop();
});
test('the bounded cache evicts inactive old pages rather than the recently visited page',async()=>{
 const cache=new ListingQueryCache(2);await cache.fetch('page1',async()=>[1]);await cache.fetch('page2',async()=>[2]);await cache.fetch('page1',async()=>[1]);await cache.fetch('page3',async()=>[3]);assert.deepEqual(cache.snapshot('page1').data,[1]);assert.equal(cache.snapshot('page2').data,undefined);assert.deepEqual(cache.snapshot('page3').data,[3]);
});
const fallback:DirectoryNavigation={city:'',keyword:'',country:'',intent:'',category:'',propertyType:'',filters:'',page:1,sort:'match',grid:true};
test('back navigation reads page, repeated filters, sort and view from the URL instead of stale server props',()=>{
 const restored=readDirectoryNavigation('materials',fallback,'?page=3&mCategory=CEMENT&mBrand=ACC&mBrand=UltraTech&sort=newest&view=list&q=cement');
 assert.equal(restored.page,3);assert.equal(restored.grid,false);assert.equal(restored.sort,'newest');assert.equal(restored.keyword,'cement');assert.deepEqual(new URLSearchParams(restored.filters).getAll('mBrand'),['ACC','UltraTech']);
 assert.equal(readDirectoryNavigation('properties',fallback,'?page=-3&sort=invalid').page,1);assert.equal(readDirectoryNavigation('properties',fallback,'?page=100000').page,10000);assert.equal(readDirectoryNavigation('properties',fallback,'?page=2.5').page,1);
});
