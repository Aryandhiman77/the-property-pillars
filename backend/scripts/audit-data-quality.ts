import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import {reviewDataQuality} from "../src/data-quality/review.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(process.env.DATABASE_URL!).hostname),"Local audit only");
const path="tmp/data-quality-before.json";
try{
  const [masters,listings,products,properties,configurations,services,profiles,users,projects]=await Promise.all([
    prisma.masterItem.findMany({orderBy:{id:"asc"}}),prisma.workspaceItem.findMany({orderBy:{id:"asc"}}),
    prisma.materialProduct.findMany({orderBy:{id:"asc"}}),prisma.property.findMany({orderBy:{id:"asc"}}),
    prisma.projectConfiguration.findMany({orderBy:{id:"asc"}}),prisma.professionalService.findMany({orderBy:{id:"asc"}}),
    prisma.domainProfile.findMany({select:{id:true,role:true,verification:true,revision:true},orderBy:{id:"asc"}}),
    prisma.user.findMany({select:{id:true,role:true,status:true},orderBy:{id:"asc"}}),prisma.builderProject.findMany({orderBy:{id:"asc"}}),
  ]);
  const snapshot=JSON.parse(JSON.stringify({masters,listings,products,properties,configurations,services,profiles,users,projects}));
  if(process.argv.includes("--verify")){assert.deepEqual(snapshot,JSON.parse(await readFile(path,"utf8")));console.log("PASS all original master, listing/domain, profile and role records unchanged.");}
  else{
    if(process.argv.includes("--report-only"))assert.deepEqual(snapshot,JSON.parse(await readFile(path,"utf8")));
    else await writeFile(path,JSON.stringify(snapshot),{flag:"wx"});
    const issues=reviewDataQuality(masters,listings,products),byId=new Map(masters.map(row=>[row.id,row]));
    function relation(kind:string,id:string,tenantId:string,parentId:string|null,childId:string|null,expectedParentKind:string,expectedChildKind:string){
      const parent=parentId?byId.get(parentId):undefined,child=childId?byId.get(childId):undefined;
      if(parentId&&(!parent||parent.kind!==expectedParentKind||parent.tenantId!==tenantId)||childId&&(!child||child.kind!==expectedChildKind||child.tenantId!==tenantId||child.parentId!==parentId))issues.push({kind,tenantId,recordIds:[id,...[parentId,childId].filter((value):value is string=>Boolean(value))],labels:[],reason:"Saved type/subcategory and parent are missing or incompatible.",action:"Review original record/hierarchy; do not infer a new category."});
    }
    for(const row of properties)relation("PROPERTY_CATEGORY_RELATIONSHIP",row.id,row.tenantId,row.categoryId,row.typeId,"PROPERTY_CATEGORY","PROPERTY_TYPE");
    for(const row of configurations){const project=projects.find(project=>project.id===row.projectId);if(project)relation("PROJECT_CONFIGURATION_RELATIONSHIP",row.id,project.tenantId,row.categoryId,row.typeId,"PROPERTY_CATEGORY","PROPERTY_TYPE");}
    for(const row of services)relation("PROFESSIONAL_CATEGORY_RELATIONSHIP",row.id,row.tenantId,row.categoryId,row.subcategoryId,"PROFESSIONAL_CATEGORY","PROFESSIONAL_SUBCATEGORY");
    for(const row of [...properties,...projects]){
      for(const [parentKey,childKey] of [["countryId","stateId"],["stateId","cityId"],["cityId","localityId"]] as const){
        const parent=row[parentKey],child=row[childKey];
        if(parent&&child&&(byId.get(child)?.parentId!==parent||byId.get(child)?.tenantId!==row.tenantId))issues.push({kind:"LOCATION_HIERARCHY_MISMATCH",tenantId:row.tenantId,recordIds:[row.id,parent,child],labels:[parentKey,childKey],reason:"Explicit saved location selections do not share the same hierarchy.",action:"Check country/region and canonical city IDs; retain legitimate same-name cities and do not infer a replacement address."});
      }
    }
    const counts=issues.reduce((result,row)=>({...result,[row.kind]:(result[row.kind]??0)+1}),{} as Record<string,number>);
    await writeFile("docs/client-requirements/SECTION_17_MANUAL_REVIEW.json",JSON.stringify({scope:"Local database snapshot only; not a production inventory audit",checkedAt:new Date().toISOString(),counts,issues},null,2));
    const safe=(value:string)=>value.replaceAll("|","\\|").replace(/[\r\n]/g," ");
    const lines=["# Section 17 — ambiguous records requiring manual review","","Local read-only audit. No record was merged, renamed, reclassified, verified or published. Similar names are review evidence, not proof of duplication. City collisions across regions can be legitimate distinct places. This report does not audit production data.","",`Checked ${masters.length} masters, ${listings.length} listings, ${products.length} products, ${properties.length} properties, ${configurations.length} project configurations and ${services.length} professional services.`,"","## Counts","",...Object.entries(counts).map(([kind,count])=>`- ${kind}: ${count}`),"","## Review queue","","Full IDs and all issues are also in SECTION_17_MANUAL_REVIEW.json. These are review candidates, not instructions to consolidate records.","","| Issue | Record IDs | Labels/context | Review action |","| --- | --- | --- | --- |"];
    for(const issue of issues)lines.push(`| ${issue.kind} | ${issue.recordIds.map(safe).join(", ")} | ${issue.labels.map(safe).join("; ")} | ${safe(issue.reason+" "+issue.action)} |`);
    if(!issues.length)lines.push("| None detected | — | — | No conclusion about fields outside this audit. |");
    lines.push("","## Category assignment limits","","Category/parent/legacy-source mismatches are flagged above. A valid FK cannot prove that a product belongs in its category; supplier specifications and packaging still need editorial review. Combined categories, approximate brand spellings and legitimate branches must be retained until evidence and approval support a reversible change.","");
    await writeFile("docs/client-requirements/SECTION_17_MANUAL_REVIEW.md",lines.join("\n"));
    console.log(JSON.stringify({masters:masters.length,listings:listings.length,products:products.length,issueCounts:counts,ambujaCandidates:issues.filter(row=>row.kind==="AMBIGUOUS_BRAND"&&row.labels.some(label=>/ambh?uja/i.test(label))).map(row=>({labels:row.labels,records:row.recordIds.length}))}));
  }
}finally{await prisma.$disconnect();}
