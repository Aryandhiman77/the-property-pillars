import {test} from "node:test";
import assert from "node:assert/strict";
import {catalogueFilter} from "@the-property-pillar/contracts";
import {readPropertySearch} from "../src/features/home/property-search-params";
import {readMaterialSearch} from "../src/features/home/material-search-params";

test("job classification has a stable URL key separate from generic directory category",()=>{
 assert.equal(catalogueFilter("jobs","JOB_CATEGORY"),"jobCategory");
 const params=new URLSearchParams(readPropertySearch({jobCategory:"CIVIL_ENGINEERING",workMode:"ON_SITE"}));
 assert.equal(params.get("jobCategory"),"CIVIL_ENGINEERING");assert(!params.has("category"));
 assert.equal(params.get("workMode"),"ON_SITE");
});
test("material subcategory IDs survive URL restoration without becoming a root category",()=>{
 const params=new URLSearchParams(readMaterialSearch({subcategoryId:"stable-subcategory-id",mCategory:["CEMENT"]}));
 assert.equal(params.get("subcategoryId"),"stable-subcategory-id");assert.deepEqual(params.getAll("mCategory"),["CEMENT"]);
 assert.equal(catalogueFilter("materials","MATERIAL_SUBCATEGORY"),"subcategoryId");
});
