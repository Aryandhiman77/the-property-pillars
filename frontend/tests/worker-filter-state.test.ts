import {test} from "node:test";
import assert from "node:assert/strict";
import {readPropertySearch} from "../src/features/home/property-search-params";
import {changeDiscoveryLocation} from "../src/features/location/discovery-location";
import {navigationSearchMatches} from "../src/features/marketplace/directory-navigation";

test("worker checkbox selections survive server URL parsing and city changes",()=>{
 const query=readPropertySearch({trade:["Carpenter","Plumber"],rating:"4",minPrice:"100",currency:"INR",rateBasis:"Hourly"});
 const params=new URLSearchParams(query);
 assert.deepEqual(params.getAll("trade"),["Carpenter","Plumber"]);
 const changed=changeDiscoveryLocation(params,{city:"Noida",countryCode:"IN",locationMode:"city"});
 assert.deepEqual(changed.getAll("trade"),["Carpenter","Plumber"]);
 assert.equal(changed.get("rating"),"4");
 assert.equal(changed.get("currency"),"INR");
 assert.equal(changed.get("minPrice"),"100");
 assert.equal(changed.get("rateBasis"),"Hourly");
});
test("navigation loading finishes for repeated checkbox query parameters",()=>{
 const target=new URLSearchParams("trade=Carpenter&trade=Plumber&rating=4");
 assert(navigationSearchMatches(new URLSearchParams("trade=Plumber&trade=Carpenter&rating=4&view=grid"),target));
 assert(!navigationSearchMatches(new URLSearchParams("trade=Carpenter&rating=4"),target));
 assert(!navigationSearchMatches(new URLSearchParams("trade=Carpenter&trade=Plumber&rating=3"),target));
});
