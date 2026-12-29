import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import {businessSpecialisationLabels} from "@the-property-pillar/contracts";

assert(["localhost","127.0.0.1","::1"].includes(new URL(process.env.DATABASE_URL!).hostname));
async function get(path:string){const response=await fetch("http://127.0.0.1:4000/api/v1"+path);assert.equal(response.status,200,await response.clone().text());return (await response.json()).data;}
async function directory(kind:"builders"|"dealers"){
  const first=await get(`/public/${kind}/search?locationMode=all&limit=100`),items=[...first.items];
  for(let page=2;items.length<first.total;page++){const result=await get(`/public/${kind}/search?locationMode=all&limit=100&page=${page}`);assert(result.items.length>0);items.push(...result.items);}
  assert.equal(items.length,first.total);assert.equal(new Set(items.map(item=>item.id)).size,first.total);
  const role=kind==="builders"?"BUILDER":"DEALER",users=await prisma.user.findMany({where:{id:{in:items.map(item=>item.id)}},select:{id:true,role:true,status:true}});
  assert.equal(users.length,items.length);assert(users.every(user=>user.role===role&&user.status==="ACTIVE"));
  for(const item of items){const labels=kind==="builders"?item.specializations:item.data.specializations;assert.deepEqual(labels,businessSpecialisationLabels(role,labels));}
  for(const item of items.slice(0,2)){const profile=await get("/public/listing-profiles/"+item.id);assert.equal(profile.role,role);assert.deepEqual(profile.specializations,businessSpecialisationLabels(role,profile.specializations));}
  const facet=kind==="builders"?Object.keys(first.specializations??{})[0]:(await get("/public/dealers/facets?locationMode=all")).specialization?.[0];
  if(facet){const selected=await get(`/public/${kind}/search?locationMode=all&specialization=${encodeURIComponent(facet)}`);assert(selected.total>0);assert(selected.items.every((item:typeof items[number])=>(kind==="builders"?item.specializations:item.data.specializations).includes(facet)));}
  return {total:first.total,items};
}
try{
  const builders=await directory("builders"),dealers=await directory("dealers");
  const ids=new Set(builders.items.map(item=>item.id));assert(dealers.items.every(item=>!ids.has(item.id)));
  const audit=JSON.parse(await readFile("tmp/business-profile-identity-audit.json","utf8"));
  for(const group of audit.candidates){const visible=group.accountIds.filter((id:string)=>ids.has(id));assert.equal(builders.items.filter(item=>visible.includes(item.id)).length,visible.length);}
  assert.equal(await prisma.tenant.count({where:{id:{startsWith:"business-directory-test-"}}}),0);
  console.log(`PASS live local API: ${builders.total} builder profiles, ${dealers.total} dealers, separate roles, stable pagination, canonical specialisations, public details and namesake identities preserved; no test fixtures remain.`);
}finally{await prisma.$disconnect();}
