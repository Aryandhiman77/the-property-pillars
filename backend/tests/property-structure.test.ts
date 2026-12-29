import {test} from "node:test";
import assert from "node:assert/strict";
import {propertyBrowsingGroups,propertyBrowseDefinitions,appliesToProperty} from "@the-property-pillar/contracts";
import {collectionSchemas} from "../src/workspace/config.js";
import {validateCollectionConsistency} from "../src/workspace/validation.js";

const rows=[...['RESIDENTIAL','COMMERCIAL','PLOT_LAND','PG_SHARED'].map(code=>({id:code,kind:'PROPERTY_CATEGORY' as const,code,parentId:null,label:code,active:true})),...propertyBrowseDefinitions.flatMap(group=>group.types.map(code=>({id:code,kind:'PROPERTY_TYPE' as const,code,parentId:group.code==='INDUSTRIAL_LOGISTICS'?'COMMERCIAL':group.code==='PG_SHARED'&&['PAYING_GUEST','CO_LIVING'].includes(code)?'RESIDENTIAL':group.code,label:code,active:true})))];
test('independent browsing groups retain physical parent IDs and distinct land classes',()=>{
 const groups=propertyBrowsingGroups(rows),industrial=groups.find(g=>g.code==='INDUSTRIAL_LOGISTICS')!;
 assert(industrial.types.some(t=>t.code==='WAREHOUSE'&&t.parentId==='COMMERCIAL'));
 assert(!groups.find(g=>g.code==='COMMERCIAL')!.types.some(t=>t.code==='WAREHOUSE'));
 assert(groups.find(g=>g.code==='PG_SHARED')!.types.some(t=>t.code==='PAYING_GUEST'&&t.parentId==='RESIDENTIAL'));
 const plots=groups.find(g=>g.code==='PLOT_LAND')!.types;assert(plots.some(t=>t.code==='AGRICULTURAL_LAND'));assert(plots.some(t=>t.code==='FARM_LAND'));
 assert.equal(new Set(groups.flatMap(g=>g.types.map(t=>t.id))).size,rows.filter(r=>r.kind==='PROPERTY_TYPE').length);
});
test('zero or missing bedrooms never convert a property into a Studio Apartment',()=>{
 for(const bedrooms of [undefined,0,1]){const parsed=collectionSchemas.properties.parse({propertyCategory:'RESIDENTIAL',propertyType:'APARTMENT',bedrooms}) as Record<string,unknown>;assert.equal(parsed.propertyType,'APARTMENT');}
 assert.equal((collectionSchemas.properties.parse({propertyCategory:'RESIDENTIAL',propertyType:'STUDIO_APARTMENT'}) as Record<string,unknown>).propertyType,'STUDIO_APARTMENT');
});
test('shared-living occupancy is separate from type and offering scope; old PG sales remain supported',()=>{
 const legacy={propertyCategory:'RESIDENTIAL',propertyType:'PAYING_GUEST',listingIntent:'SALE'};
 assert.doesNotThrow(()=>validateCollectionConsistency('properties',legacy));
 assert.doesNotThrow(()=>validateCollectionConsistency('properties',{...legacy,offeringScope:'Entire property'}));
 assert.throws(()=>validateCollectionConsistency('properties',{...legacy,offeringScope:'Bed or room'}));
 for(const listingIntent of ['RENT','LEASE']){const data={...legacy,listingIntent,offeringScope:'Bed or room',rentalUnit:'Per Bed',roomSharing:'Shared Room',occupancyCapacity:'Double Occupancy'};assert(appliesToProperty('sharedAccommodation',data));assert.doesNotThrow(()=>validateCollectionConsistency('properties',data));assert.equal(collectionSchemas.properties.parse(data).listingIntent,listingIntent);}
 assert(!appliesToProperty('sharedAccommodation',{...legacy,listingIntent:'LEASE',offeringScope:'Entire property'}));
});
