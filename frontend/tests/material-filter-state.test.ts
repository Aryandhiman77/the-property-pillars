import {test} from "node:test";
import assert from "node:assert/strict";
import {readMaterialSearch,materialSearchKeys} from "../src/features/home/material-search-params";
import {readDirectoryNavigation,type DirectoryNavigation} from "../src/features/marketplace/directory-navigation";
import {changeDiscoveryLocation} from "../src/features/location/discovery-location";
test("material group, stable category IDs, specifications and selling units survive city changes and reload",()=>{
 const query=readMaterialSearch({materialGroup:"WOOD_BOARDS",mCategory:["PLYWOOD_BOARDS","custom-category-id"],mUnit:"SHEET",mSpec:JSON.stringify({id:"thickness",value:"18"}),minPrice:"20",currency:"INR"});
 assert(materialSearchKeys.includes("materialGroup"));
 const changed=changeDiscoveryLocation(new URLSearchParams(query),{city:"Noida",countryCode:"IN",locationMode:"city"});
 assert.equal(changed.get("materialGroup"),"WOOD_BOARDS");assert.deepEqual(changed.getAll("mCategory"),["PLYWOOD_BOARDS","custom-category-id"]);assert.equal(changed.get("mUnit"),"SHEET");
 const fallback:DirectoryNavigation={city:"",keyword:"",country:"",intent:"",category:"",propertyType:"",filters:"",page:1,sort:"match",grid:true};
 const restored=readDirectoryNavigation("materials",fallback,"?category=BRICKS&"+changed);
 assert.equal(restored.category,"BRICKS");assert.equal(new URLSearchParams(restored.filters).get("materialGroup"),"WOOD_BOARDS");
 assert.equal(new URLSearchParams(readMaterialSearch({materialGroup:"UNKNOWN"})).has("materialGroup"),false);
});
