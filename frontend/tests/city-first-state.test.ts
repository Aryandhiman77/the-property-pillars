import {test} from "node:test";
import assert from "node:assert/strict";
import {changeDiscoveryLocation,readSearchLocation,discoveryLocationParams,discoveryLocationScopeParams,searchLocationName} from "../src/features/location/discovery-location";
test("city changes preserve compatible filters and clear dependent geography and pages",()=>{
 const previous=new URLSearchParams({intent:"RENT",types:"APARTMENT",minPrice:"10000",maxPrice:"30000",currency:"INR",trade:"Carpenter",nearCity:"Ambala",localityName:"Old Sector",projectName:"Old Project",radius:"10",page:"4",q:"Old city"});
 const next=changeDiscoveryLocation(previous,{city:"Noida",state:"Uttar Pradesh",countryCode:"IN",cityId:"1234",locationMode:"city"});
 for(const key of ["intent","types","minPrice","maxPrice","currency","trade"])assert.equal(next.get(key),previous.get(key));
 for(const key of ["localityName","projectName","radius","page","q"])assert(!next.has(key));
 assert.equal(next.get("nearCity"),"Noida");assert.equal(next.get("nearCityId"),"1234");
 assert.equal(previous.get("nearCity"),"Ambala","original URL object remains unchanged");
});
test("explicit URL city wins over saved preferences and All Cities cannot fall back to GPS",()=>{
 const city={city:"Noida",state:"Uttar Pradesh",countryCode:"IN",locationMode:"city" as const};
 assert.deepEqual(discoveryLocationParams(city),discoveryLocationScopeParams(city));
 const shared=new URLSearchParams({place:JSON.stringify({kind:"city",value:"Panchkula",context:"Haryana",country:"IN",cityId:"1234",exact:true}),nearCity:"Ambala"});
 assert.equal(readSearchLocation(shared)?.city,"Panchkula");
 const inherited=discoveryLocationParams(readSearchLocation(shared));
 assert.deepEqual(inherited.getAll("place"),shared.getAll("place"),"marketplace tabs retain the structured URL selection");
 const all=changeDiscoveryLocation(shared,{locationMode:"all"});
 assert.equal(readSearchLocation(all)?.locationMode,"all");
 assert.equal(searchLocationName(all,{city:"Ambala"}),"");
});
