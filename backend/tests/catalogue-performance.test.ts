import assert from "node:assert/strict";
import {test} from "node:test";
import request from "supertest";
import type {Prisma} from "@prisma/client";
import {app} from "../src/app.js";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {projectCatalogueRow,selectCatalogueEntry} from "../src/profiles/catalogue.js";

test("preloaded catalogue selection preserves ID/code/name/alias precedence and ambiguity behaviour",()=>{
  const row=(id:string,code:string,name:string,aliases:string[]=[])=>projectCatalogueRow({id,code,name,kind:"MATERIAL_CATEGORY",parentId:null,active:true,sortOrder:0,imageUrl:null,catalogue:{aliases},createdAt:new Date(),updatedAt:new Date()});
  const first=row("one","CEMENT","Cement",["Old cement"]),second=row("two","PAINT","Paint",["Shared term"]),third=row("three","LIME","Lime",["Shared term"]);
  const rows=[first,second,third];for(const key of ["one","CEMENT","Cement","Old cement"])assert.equal(selectCatalogueEntry(rows,key)?.id,"one");
  assert.equal(selectCatalogueEntry(rows,"Old cement",true),null);assert.equal(selectCatalogueEntry(rows,"unknown"),null);assert.throws(()=>selectCatalogueEntry(rows,"Shared term"),/Choose the category/);
});

test("category detail uses one master query, keeps public scope, legacy IDs and pagination",{skip:process.env.RUN_SEO_PERFORMANCE_CHECK!=="1",timeout:60000},async()=>{
  assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant=await prisma.tenant.create({data:{name:"Isolated catalogue performance",masterCatalogVersion:10}}),foreign=await prisma.tenant.create({data:{name:"Foreign catalogue fixture"}}),priorTenant=env.PUBLIC_TENANT_ID;
  const original=prisma.masterItem.findMany.bind(prisma.masterItem);let reads=0;
  try{
    env.PUBLIC_TENANT_ID=tenant.id;
    const root=await prisma.masterItem.create({data:{tenantId:tenant.id,kind:"PROPERTY_CATEGORY",code:"RESIDENTIAL",name:"Residential",catalogue:{slug:"saved-residential",supportedCountries:["IN"]}}});
    const child=await prisma.masterItem.create({data:{tenantId:tenant.id,kind:"PROPERTY_TYPE",code:"APARTMENT",name:"Apartment / Flat",parentId:root.id,catalogue:{aliases:["Old apartment"]}}});
    const legacy=await prisma.masterItem.create({data:{tenantId:tenant.id,kind:"PROPERTY_TYPE",code:"FLAT",name:"Apartment / Flat",parentId:root.id}});
    const inactive=await prisma.masterItem.create({data:{tenantId:tenant.id,kind:"PROPERTY_CATEGORY",code:"INACTIVE",name:"Inactive",active:false}});
    const other=await prisma.masterItem.create({data:{tenantId:foreign.id,kind:"PROPERTY_CATEGORY",code:"RESIDENTIAL",name:"Foreign category"}});
    prisma.masterItem.findMany=((args?:Prisma.MasterItemFindManyArgs)=>{reads++;return original(args);}) as typeof prisma.masterItem.findMany;
    const get=async(key:string,query={})=>{reads=0;const response=await request(app).get("/api/v1/public/catalogue/"+encodeURIComponent(key)).query({module:"properties",...query});assert.equal(reads,1);return response;};
    let response=await get(root.id);assert.equal(response.status,200);assert.equal(response.body.data.slug,"saved-residential");
    response=await get("Old apartment");assert.equal(response.status,200);assert.equal(response.body.data.id,child.id);
    response=await get(legacy.id);assert.equal(response.status,200);assert.equal(response.body.data.id,legacy.id);
    assert.equal((await get(root.id,{country:"US"})).status,404);assert.equal((await get(inactive.id)).status,404);assert.equal((await get(other.id)).status,404);
    const first=(await request(app).get("/api/v1/public/catalogue").query({module:"properties",limit:1}).expect(200)).body.data;
    const second=(await request(app).get("/api/v1/public/catalogue").query({module:"properties",limit:1,cursor:first.next}).expect(200)).body.data;
    assert.notEqual(first.items[0].id,second.items[0].id);assert.equal(first.total,2);assert.equal(second.next,null);
  }finally{
    prisma.masterItem.findMany=original;env.PUBLIC_TENANT_ID=priorTenant;
    const ids=[tenant.id,foreign.id];await prisma.masterItem.deleteMany({where:{tenantId:{in:ids},parentId:{not:null}}});await prisma.masterItem.deleteMany({where:{tenantId:{in:ids}}});await prisma.tenant.deleteMany({where:{id:{in:ids}}});await prisma.$disconnect();
  }
});
