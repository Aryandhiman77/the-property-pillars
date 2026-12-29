import assert from "node:assert/strict";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {syncRecruitmentCatalogue} from "../src/profiles/job-catalogue.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname),"Local database only");
try{
 const tenant=await prisma.tenant.findFirstOrThrow({where:{id:env.PUBLIC_TENANT_ID,isDemo:false},select:{id:true}});
 if(!process.argv.includes("--apply")){console.log("Preview only. --apply adds missing recommended job categories without changing existing records.");}
 else console.log(JSON.stringify(await prisma.$transaction(tx=>syncRecruitmentCatalogue(tx,tenant.id))));
}finally{await prisma.$disconnect();}
