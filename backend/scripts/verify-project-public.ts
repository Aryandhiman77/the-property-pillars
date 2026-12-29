import assert from "node:assert/strict";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {publicProjectWhere} from "../src/projects/public-visibility.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
const base="http://127.0.0.1:4000/api/v1";
const count=await prisma.builderProject.count({where:publicProjectWhere(env.PUBLIC_TENANT_ID)});
assert.equal(count,0,"Review fixtures before using the empty-inventory assertion.");
for(const path of ["/public/new-projects","/public/new-projects?city=Ambala","/public/new-projects?city=Noida","/public/new-projects?category=Residential+Projects","/public/new-projects?category=Industrial+Projects","/public/projects"]){
 const response=await fetch(base+path);assert.equal(response.status,200,path);const {data}=await response.json();assert.equal(Array.isArray(data)?data.length:data.total,0,path);assert.match(response.headers.get("cache-control")??"",/no-store/);
}
const privateProject=await prisma.builderProject.findFirstOrThrow({where:{tenantId:env.PUBLIC_TENANT_ID,publication:"UNPUBLISHED"}});
for(const path of ["/public/new-projects/"+privateProject.slug,"/public/new-projects/"+privateProject.id,"/public/project-builders/"+privateProject.builderProfileId,"/projects/"+privateProject.id+"/assets"])assert.equal((await fetch(base+path)).status,404,path);
const facets=await fetch(base+"/public/new-projects/facets");assert.equal(facets.status,200);for(const values of Object.values((await facets.json()).data))assert.deepEqual(values,[]);
assert.equal((await fetch(base+"/profiles/professional-services")).status,401);
assert.equal((await fetch(base+"/public/professionals/search?professionalGroup=INVALID")).status,422);
const catalogue=await fetch(base+"/public/catalogue?module=professionals&limit=250");assert.equal(catalogue.status,200);assert((await catalogue.json()).data.items.every((row:{active:boolean})=>row.active));
assert.deepEqual((await(await fetch(base+"/public/professionals/not-a-public-profile/services")).json()).data,[]);
console.log("PASS public project directories/facets/category aliases, private project and builder 404, no-store, professional authentication, group validation and inactive-category exclusion.");
await prisma.$disconnect();
