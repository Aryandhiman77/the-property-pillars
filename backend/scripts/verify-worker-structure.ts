import assert from "node:assert/strict";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
const base="http://127.0.0.1:4000/api/v1",tenantId=env.PUBLIC_TENANT_ID;
async function get(path:string){const response=await fetch(base+path);assert.equal(response.status,200,path);return (await response.json()).data;}
const rows=(await get("/public/catalogue?module=workers&limit=250&purpose=HIRE")).items;
const masters=await prisma.masterItem.findMany({where:{tenantId,kind:"TRADE",active:true}});assert.equal(rows.length,masters.length);
const cctv=masters.find(row=>row.code==="CCTV_SECURITY_SYSTEM_INSTALLER")!;assert(cctv);
for(const q of ["CCTV","CCTV and Security System Installer"]){const matches=await get("/public/catalogue?kind=TRADE&q="+encodeURIComponent(q));assert(matches.items.some((row:{id:string})=>row.id===cctv.id));}
const result=await get("/public/workers/search?locationMode=all");assert.equal(new Set(result.items.map((row:{data:{advertiserId:string}})=>row.data.advertiserId)).size,result.items.length);
for(const row of result.items){assert(!("workerAddress" in row.data));assert(!("latitude" in row.data));assert(!("googleMapsUrl" in row.data));}
for(const params of ["minPrice=1&currency=INR","sort=price-low&currency=INR","rateBasis=Hourly"]){assert.equal((await fetch(base+"/public/workers/search?locationMode=all&"+params)).status,422);}
const daily=await get("/public/workers/search?locationMode=all&rateBasis=Daily&currency=INR&sort=price-low");
for(const row of daily.items){assert.equal(row.data.currency,"INR");assert.equal(row.data.rateType,"Daily");assert(row.data.dailyRate>0);}
assert.equal((await fetch(base+"/profiles/me")).status,401);
console.log(`PASS ${rows.length} shared trade choices, CCTV identity and aliases, ${result.total} distinct public workers, rate basis/currency validation, daily pricing and private location exclusion.`);
await prisma.$disconnect();
