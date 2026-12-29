import assert from "node:assert/strict";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {seedSpecifications} from "../src/materials/specifications.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname),"Local database only");
try{
 const tenants=await prisma.tenant.findMany({where:{isDemo:false},select:{id:true}});
 for(const tenant of tenants){
  if(!process.argv.includes("--apply")){console.log("Preview only: use --apply to add missing optional specification definitions.");break;}
  console.log(JSON.stringify(await prisma.$transaction(tx=>seedSpecifications(tx,tenant.id),{timeout:30000})));
 }
}finally{await prisma.$disconnect();}
