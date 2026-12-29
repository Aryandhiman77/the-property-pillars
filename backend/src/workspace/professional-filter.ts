import {Prisma} from "@prisma/client";
import {professionalServiceGroup} from "@the-property-pillar/contracts";
import {catalogueRows,catalogueSearchValues} from "../profiles/catalogue.js";
import {publicProfessionalServiceWhere,professionalOfferSupportsCountry} from "../profiles/professional-services.js";
import {workspacePrisma as db} from "./db.js";

export async function professionalDirectoryFilter(tenantId:string,query:{professionalGroup?:string;serviceType?:string;scope?:string},tx:Prisma.TransactionClient=db):Promise<Prisma.WorkspaceItemWhereInput>{
 const all=await catalogueRows(tenantId,["PROFESSIONAL_CATEGORY"],{includeInactive:true},tx);
 const terms=query.serviceType?await catalogueSearchValues(tenantId,"PROFESSIONAL_CATEGORY",[query.serviceType],tx):undefined;
 const legal=(code:string)=>professionalServiceGroup(code)?.code==="LEGAL_DOCUMENTATION"||code==="VASTU_CONSULTANT";
 const selected=all.filter(row=>(!query.professionalGroup||professionalServiceGroup(row.code)?.code===query.professionalGroup)&&(!terms||[row.id,row.name,row.code,...row.aliases].some(value=>terms.some(term=>term.toLowerCase()===value.toLowerCase())))&&(!query.scope||(query.scope==="legal-vastu"?legal(row.code):!legal(row.code))));
 const values=terms&&!query.professionalGroup&&!query.scope?terms:selected.flatMap(row=>[row.id,row.code,row.name,...row.aliases]);
 const primary=values.length?await tx.$queryRaw<{id:string}[]>(Prisma.sql`SELECT id FROM "WorkspaceItem" WHERE "tenantId"=${tenantId} AND collection='SERVICE_PROFILES' AND lower(data->>'serviceType') IN (${Prisma.join([...new Set(values.map(value=>value.toLowerCase()))])})`):[];
 const offered=await tx.professionalService.findMany({
  where:{...publicProfessionalServiceWhere(tenantId),categoryId:{in:selected.map(row=>row.id)}},
  select:{category:{select:{catalogue:true}},subcategory:{select:{catalogue:true}},
   profile:{select:{profile:{select:{userId:true,choices:{where:{field:"country"},select:{master:{select:{code:true}}}}}}}}}
 });
 const OR:Prisma.WorkspaceItemWhereInput[]=[{id:{in:primary.map(row=>row.id)}},{ownerId:{in:offered.filter(row=>professionalOfferSupportsCountry(row.category?.catalogue,row.subcategory?.catalogue,row.profile.profile.choices[0]?.master.code)).map(row=>row.profile.profile.userId)}}];
 if(query.scope&&!query.serviceType&&!query.professionalGroup){const legacy={OR:["lawyer","legal","vastu","document"].map(value=>({data:{path:["serviceType"],string_contains:value,mode:"insensitive" as const}}))};OR.push(query.scope==="legal-vastu"?legacy:{NOT:legacy});}
 return {OR};
}
