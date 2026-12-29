/** Local read-only audit; never publishes or synthesises projects from property names. */
import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {publicProjectWhere} from "../src/projects/public-visibility.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
const projects=await prisma.builderProject.findMany({orderBy:{id:"asc"},include:{phases:true,towers:true,configurations:true,units:true,media:true,plans:true,documents:true}});
const workspace=await prisma.workspaceItem.findMany({where:{collection:"BUILDER_PROJECTS"},orderBy:{id:"asc"}});
const properties=await prisma.property.findMany({orderBy:{id:"asc"},select:{id:true,tenantId:true,projectId:true,projectUnitId:true}});
const snapshot=JSON.stringify({projects,workspace,properties});
if(process.argv.includes("--verify")){
 assert.equal(snapshot,await readFile("tmp/project-inventory-before.json","utf8"));
 console.log("PASS existing project inventory, relationships and source records unchanged.");
}else{
 await writeFile("tmp/project-inventory-before.json",snapshot);
 const publishedProperties=await prisma.workspaceItem.findMany({where:{collection:"PROPERTIES",status:"PUBLISHED",publicAt:{not:null}},select:{data:true}});
 const names=publishedProperties.flatMap(row=>{const data=row.data as Record<string,unknown>;return typeof data.projectOrSociety==="string"&&data.projectOrSociety.trim()?[data.projectOrSociety.trim()]:[];});
 const count=(rows:{[key:string]:unknown}[],key:string)=>rows.reduce<Record<string,number>>((out,row)=>{const value=String(row[key]);out[value]=(out[value]??0)+1;return out;},{});
 const report={scope:"local database only",projects:projects.length,workspace:workspace.length,public:await prisma.builderProject.count({where:publicProjectWhere(env.PUBLIC_TENANT_ID)}),publication:count(projects,"publication"),moderation:count(projects,"moderation"),workspaceStatus:count(workspace,"status"),withoutPublicAt:workspace.filter(row=>!row.publicAt).length,withoutCategory:projects.filter(row=>!row.category).length,withoutConfigurations:projects.filter(row=>!row.configurations.length).length,withoutBuilder:projects.filter(row=>!row.builderProfileId).length,missingDomain:workspace.filter(row=>!projects.some(project=>project.id===row.id)).length,migrationNotes:await prisma.projectMigrationNote.count(),linkedProperties:properties.filter(row=>row.projectId).length,linkedUnits:properties.filter(row=>row.projectUnitId).length,publishedProperties:publishedProperties.length,freeTextSocietyCount:names.length,distinctFreeTextSocietyCount:new Set(names).size,indexes:await prisma.$queryRaw`SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='BuilderProject' ORDER BY indexname`};
 await writeFile("tmp/project-inventory-audit.json",JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
await prisma.$disconnect();
