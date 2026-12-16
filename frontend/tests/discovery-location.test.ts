import {test} from "node:test";
import assert from "node:assert/strict";
import {discoveryLocationParams,discoveryLocationScopeParams,scopedLocationHref,readDiscoveryPreference} from "../src/features/location/discovery-location";
import {directoryLocationParams} from "../src/features/marketplace/directory-request";
test("default location is an ordering hint; user searches and filters receive no header constraints",()=>{
 const place={city:"Ambala",county:"Ambala Cantt",state:"Haryana",countryCode:"IN",area:"Preet Nagar",latitude:30.3365,longitude:76.8666};
 const defaults=discoveryLocationParams(place);assert.equal(defaults.get("nearCity"),"Ambala");assert.equal(defaults.get("nearCountry"),"IN");assert(!defaults.has("place"));assert(!defaults.has("country"));
 assert.equal(readDiscoveryPreference(defaults)?.city,"Ambala");
 for(const kind of ["properties","dealers","materials","workers","professionals","jobs"] as const){
   const params=directoryLocationParams(kind,place);assert.equal(params.get("nearCity"),"Ambala");assert(!params.has("place"));assert(!params.has("country"));
   const city=directoryLocationParams(kind,place,"Delhi");assert.equal(city.get("location"),"Delhi");assert(!city.has("nearCity"));assert(!city.has("nearCountry"));assert(!city.has("latitude"));
   const filters=directoryLocationParams(kind,place,"","",false);assert.equal(filters.size,0);
 }
 const explicit=discoveryLocationScopeParams(place);assert.deepEqual(explicit.getAll("place").map(v=>JSON.parse(v).value),["Ambala","Ambala Cantt"]);
 const url=new URL(scopedLocationHref("/materials",place),"https://example.test");assert.equal(url.searchParams.get("nearCity"),"Ambala");assert(!url.searchParams.has("place"));
});
