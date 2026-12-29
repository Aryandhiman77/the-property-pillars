import {test} from "node:test";
import assert from "node:assert/strict";
import {defaultDiscoveryPlaces,discoveryPreferenceShape} from "../src/workspace/discovery-order.js";
import {discoveryPlaceNames} from "../src/locations/discovery-names.js";
import {findDeliveryCities,nearbyDeliveryCities} from "../src/locations/delivery-cities.js";
import {placeSchema} from "../src/workspace/search-filters.js";
import {z} from "zod";

test("new exact city selections agree with structured search and do not silently expand",()=>{
 const city=findDeliveryCities("Noida","IN","Uttar Pradesh")[0]!;
 assert(city);
 const q={nearCity:city.name,nearCountry:city.countryCode,nearState:city.region,nearCityId:city.id,locationMode:"city" as const};
 const places=defaultDiscoveryPlaces({...q,q:"villa",intent:"SALE",minPrice:1000000});
 assert.equal(places.length,1);assert.equal(places[0]!.cityId,city.id);assert.equal(places[0]!.exact,true);
 assert.deepEqual(discoveryPlaceNames(places[0]!),discoveryPlaceNames(placeSchema.parse({kind:"city",value:city.name,country:city.countryCode,context:city.region,cityId:city.id,exact:true})));
 assert.deepEqual(defaultDiscoveryPlaces({...q,place:[{kind:"city",value:"Delhi"}]}),[]);
 assert.deepEqual(defaultDiscoveryPlaces({...q,locationMode:"all"}),[]);
 assert.throws(()=>defaultDiscoveryPlaces({...q,nearCountry:"US"}));
 assert.throws(()=>defaultDiscoveryPlaces({...q,nearCity:"Ambala"}));
 assert.equal(defaultDiscoveryPlaces({nearCityId:city.id,locationMode:"city"})[0]?.cityId,city.id);
 assert(!z.object(discoveryPreferenceShape).safeParse({...q,locationMode:"unknown"}).success);
});
test("exact aliases preserve named zones and separate neighbouring cities",()=>{
 const exact=(value:string)=>discoveryPlaceNames({value,country:"IN",exact:true});
 assert(exact("Bangalore").includes("Bengaluru"));
 assert(!exact("Bangalore East").includes("Bangalore West"));
 assert(!exact("Mumbai").includes("Western Mumbai"));
 assert(!exact("Chandigarh").includes("Panchkula"));
 assert(!exact("Chandigarh").includes("Mohali"));
});

test("legacy Chandigarh preferences resolve the UT and retain its region in every discovery scope",()=>{
 const scope=defaultDiscoveryPlaces({nearCity:"Chandigarh",nearCountry:"IN",locationMode:"city"});
 assert.equal(scope[0]?.cityId,"1274746");
 assert.equal(scope[0]?.context,"Chandigarh");
 assert.equal(scope[0]?.country,"IN");
 assert.deepEqual(scope,defaultDiscoveryPlaces({nearCity:"Chandigarh",nearCountry:"IN",nearState:"Chandigarh",nearCityId:"1274746",locationMode:"city"}));
 const tripura=defaultDiscoveryPlaces({nearCity:"Chandigarh",nearCountry:"IN",nearState:"Tripura",locationMode:"city"});
 assert.equal(tripura[0]?.cityId,"13494735");
 assert.equal(tripura[0]?.context,"Tripura");
 assert.throws(()=>defaultDiscoveryPlaces({nearCity:"Springfield",nearCountry:"US",locationMode:"city"}));
 assert.throws(()=>defaultDiscoveryPlaces({nearCity:"Chandigarh",locationMode:"city"}));
});
test("nearby is an explicit bounded catalogue-centre search, not global ranking",()=>{
 const city=findDeliveryCities("Chandigarh","IN")[0]!;
 const nearby=nearbyDeliveryCities(city.id);
 assert(nearby.some(item=>item.id===city.id));
 assert(nearby.some(item=>/panchkula/i.test(item.name)));
 assert(!nearby.some(item=>/delhi|noida/i.test(item.name)));
 assert(nearby.every(item=>item.countryCode==="IN"));
 const places=defaultDiscoveryPlaces({locationMode:"nearby",nearCity:city.name,nearCityId:city.id,nearCountry:"IN",nearState:city.region});
 assert(places.every(item=>item.exact&&item.cityId));
 assert.throws(()=>defaultDiscoveryPlaces({locationMode:"nearby",nearCity:"Uncatalogued Example"}));
});
