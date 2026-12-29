import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
const masters=await prisma.masterItem.findMany({where:{kind:"TRADE"},orderBy:{id:"asc"}});
const profiles=await prisma.domainProfile.findMany({where:{role:"BLUE_COLLAR_WORKER"},orderBy:{id:"asc"},include:{workerProfile:true,choices:{orderBy:[{field:"asc"},{masterId:"asc"}]}}});
const listings=await prisma.workspaceItem.findMany({where:{collection:"WORKER_PROFILES"},orderBy:{id:"asc"}});
const current=JSON.parse(JSON.stringify({masters,profiles,listings}));
if(process.argv.includes("--verify")){
 const original=JSON.parse(await readFile("tmp/worker-structure-before.json","utf8"));
 for(const kind of ["masters","profiles","listings"] as const)for(const row of original[kind]){
  const saved=current[kind].find((value:{id:string})=>value.id===row.id);assert(saved,"Missing original "+kind+" record");
  if(kind==="profiles"&&saved.workerProfile)for(const field of ["workerType","teamSize","rates","availabilityPreference"])if(!Object.hasOwn(row.workerProfile??{},field))delete saved.workerProfile[field];
  assert.deepEqual(saved,row);
 }
 assert.equal(current.profiles.length,original.profiles.length);assert.equal(current.listings.length,original.listings.length);
 console.log(`PASS ${profiles.length} original worker profiles, ${listings.length} listings and ${original.masters.length} trade records unchanged.`);
}else{
 await writeFile("tmp/worker-structure-before.json",JSON.stringify(current));
 const report={scope:"local only",trades:masters.length,activeTrades:masters.filter(row=>row.active).length,profiles:profiles.length,listings:listings.length,publicListings:listings.filter(row=>row.publicAt&&["AVAILABLE","BUSY"].includes(row.status)).length,unmatchedTradeText:listings.flatMap(row=>{const trade=(row.data as Record<string,unknown>).trade;return typeof trade==="string"&&!masters.some(master=>[master.id,master.code,master.name].some(value=>value.toLowerCase()===trade.toLowerCase()))?[trade]:[];}),primaryTradeLinks:profiles.filter(row=>row.choices.some(choice=>choice.field==="trade")).length,rateBases:[...new Set(profiles.map(row=>row.workerProfile?.rateType))],travel:profiles.map(row=>row.workerProfile?.travel),catalogue:masters.map(row=>({id:row.id,code:row.code,name:row.name,active:row.active}))};
 await writeFile("tmp/worker-structure-audit.json",JSON.stringify(report,null,2));console.log(JSON.stringify({...report,catalogue:undefined},null,2));
}
await prisma.$disconnect();
