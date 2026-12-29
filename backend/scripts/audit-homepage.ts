import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname),"Local database only");
try {
 const records=await prisma.workspaceItem.findMany({where:{collection:"PROPERTIES"},orderBy:{id:"asc"}});
 const masters=await prisma.masterItem.findMany({where:{kind:{in:["PROPERTY_CATEGORY","PROPERTY_TYPE","MATERIAL_CATEGORY","PROFESSIONAL_CATEGORY"]}},orderBy:{id:"asc"}});
 const snapshot=JSON.stringify({records,masters}),file="tmp/homepage-before.json";
 if(process.argv.includes("--verify")){assert.deepEqual(JSON.parse(snapshot),JSON.parse(await readFile(file,"utf8")));console.log(`PASS ${records.length} original property records and ${masters.length} category/type masters unchanged, including inactive categories and IDs.`);}
 else {await writeFile(file,snapshot,{flag:"wx"});console.log(JSON.stringify({scope:"local only",properties:records.length,published:records.filter(row=>row.status==="PUBLISHED"&&row.publicAt).length,masters:masters.length,inactiveMasters:masters.filter(row=>!row.active).length}));}
} finally {await prisma.$disconnect();}
