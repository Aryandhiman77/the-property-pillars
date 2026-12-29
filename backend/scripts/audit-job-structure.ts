import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname),"Local database only");
try{
 const [masters,records,profiles,saved,events]=await Promise.all([
  prisma.masterItem.findMany({where:{kind:"JOB_CATEGORY"},orderBy:{id:"asc"}}),
  prisma.workspaceItem.findMany({where:{collection:{in:["JOBS","JOB_APPLICATIONS"]}},orderBy:{id:"asc"}}),
  prisma.domainProfile.findMany({where:{role:"WHITE_COLLAR_SEEKER"},orderBy:{id:"asc"},include:{jobSeekerProfile:true,choices:{orderBy:[{field:"asc"},{masterId:"asc"}]},files:{orderBy:{id:"asc"}}}}),
  prisma.savedJob.findMany({orderBy:[{userId:"asc"},{jobId:"asc"}]}),
  prisma.workspaceEvent.findMany({where:{item:{collection:{in:["JOBS","JOB_APPLICATIONS"]}}},orderBy:{id:"asc"}}),
 ]);
 const current=JSON.parse(JSON.stringify({masters,records,profiles,saved,events})),path="tmp/job-structure-before.json";
 if(process.argv.includes("--verify")){
  const original=JSON.parse(await readFile(path,"utf8"));
  for(const row of original.masters)assert.deepEqual(current.masters.find((value:{id:string})=>value.id===row.id),row);
  for(const key of ["records","profiles","saved","events"] as const)assert.deepEqual(current[key],original[key],`Original ${key} changed`);
  console.log(`PASS ${records.filter(row=>row.collection==="JOBS").length} original vacancies, ${records.filter(row=>row.collection==="JOB_APPLICATIONS").length} applications, ${profiles.length} seeker profiles, all resume/file references, consents, saved jobs and events unchanged; ${original.masters.length} original category masters preserved.`);
 }else{
  await writeFile(path,JSON.stringify(current),{flag:"wx"});
  const jobs=records.filter(row=>row.collection==="JOBS"),applications=records.filter(row=>row.collection==="JOB_APPLICATIONS");
  const report={scope:"local only",categories:masters.map(row=>({id:row.id,code:row.code,name:row.name,active:row.active})),vacancies:jobs.length,published:jobs.filter(row=>row.status==="PUBLISHED"&&row.publicAt).length,applications:applications.length,seekerProfiles:profiles.length,savedJobs:saved.length,
   categoryCounts:jobs.reduce((counts,row)=>{const category=String((row.data as Record<string,unknown>).category??"(unclassified)");counts[category]=(counts[category]??0)+1;return counts;},{} as Record<string,number>),
   employmentTypes:[...new Set(jobs.map(row=>(row.data as Record<string,unknown>).employmentType))],workModes:[...new Set(jobs.map(row=>(row.data as Record<string,unknown>).workMode))],
   samples:jobs.slice(0,10).map(row=>({id:row.id,title:row.title,status:row.status,category:(row.data as Record<string,unknown>).category})),
  };
  await writeFile("tmp/job-structure-audit.json",JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }
}finally{await prisma.$disconnect();}
