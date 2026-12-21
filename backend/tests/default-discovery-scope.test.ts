import {test} from "node:test";
import assert from "node:assert/strict";
import {defaultDiscoveryPlaces} from "../src/workspace/discovery-order.js";
test("default city scope survives purpose, category and sort controls but explicit searches override it",()=>{
 const location={nearCity:"Ambala",nearCounty:"Ambala Cantt",nearState:"Haryana",nearCountry:"IN"};
 assert.deepEqual(defaultDiscoveryPlaces({...location,intent:"SALE",category:"CEMENT",sort:"newest"}).map(place=>place.value),["Ambala","Ambala Cantt"]);
 for(const search of [{q:"Noida"},{city:"Noida"},{place:[{kind:"city",value:"Noida"}]},{country:"GB"}])assert.deepEqual(defaultDiscoveryPlaces({...location,...search}),[]);
});
