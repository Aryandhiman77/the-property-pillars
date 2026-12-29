import {Prisma} from "@prisma/client";
import {z} from "zod";
import {materialCategories} from "@the-property-pillar/contracts";
import {masterCode, masterSeed} from "../profiles/masters.js";
import {ApiError} from "../utils/api-error.js";
import {masterDependencies,recordMasterChange,updateMasterEntry} from "../profiles/master-maintenance.js";
import {readCatalogueMetadata} from "../profiles/catalogue-metadata.js";

export const categoryImportInput=z.object({csv:z.string().min(1).max(250_000),mode:z.enum(["preview","apply"]),acknowledgeDependencies:z.boolean().optional(),versions:z.record(z.string(),z.string().datetime()).optional()}).strict();
type Category={code:string;name:string;active:boolean;sortOrder:number};
export type CategoryImportRow=Category&{row:number;action:"create"|"update"};
type Issue={row:number;message:string};

/** RFC 4180 quoting, CRLF, embedded commas/newlines and UTF-8 BOM. */
function csvRows(input:string){
  const rows:{row:number;cells:string[]}[]=[];
  let cells:string[]=[],cell="",quoted=false,closed=false,line=1,start=1;
  const source=input.replace(/^\uFEFF/,"");
  const finish=()=>{cells.push(cell.trim());if(cells.some(Boolean))rows.push({row:start,cells});cells=[];cell="";closed=false;start=line+1;};
  for(let i=0;i<source.length;i++){
    const c=source[i]!;
    if(quoted){if(c==='"'){if(source[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else{cell+=c;if(c==='\n')line++;}continue;}
    if(c==='"'){if(cell.trim()||closed)throw new ApiError(422,"INVALID_CSV",`Unexpected quote on row ${line}.`);quoted=true;cell="";}
    else if(c===','){cells.push(cell.trim());cell="";closed=false;}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&source[i+1]==='\n')i++;finish();line++;start=line;}
    else {if(closed&&!/\s/.test(c))throw new ApiError(422,"INVALID_CSV",`Unexpected text after a quote on row ${line}.`);cell+=c;}
  }
  if(quoted)throw new ApiError(422,"INVALID_CSV","A quoted value has no closing quote.");
  if(cell||cells.length)finish();
  if(rows.length<2)throw new ApiError(422,"INVALID_CSV","Include a header and at least one category row.");
  if(rows.length>501)throw new ApiError(422,"INVALID_CSV","Import up to 500 categories at a time.");
  return rows;
}

export function planCategoryImport(csv:string,existing:Category[]){
  const [header,...source]=csvRows(csv);
  const names=header!.cells.map(name=>name.toLowerCase().replace(/[\s_]/g,""));
  if(!names.includes("name")||names.some(name=>!["name","code","sortorder","active"].includes(name))||new Set(names).size!==names.length)
    throw new ApiError(422,"INVALID_CSV","Use name,code,sortOrder,active as the CSV columns. Only name is required.");
  const rows:CategoryImportRow[]=[],errors:Issue[]=[],codes=new Set<string>(),labels=new Set<string>();
  const byCode=new Map(existing.map(row=>[row.code.toUpperCase(),row]));
  for(const entry of source){
    const fail=(message:string)=>errors.push({row:entry.row,message});
    if(entry.cells.length!==names.length){fail("The number of values must match the header.");continue;}
    const values=Object.fromEntries(names.map((key,index)=>[key,entry.cells[index]!]));
    const name=values.name!.trim();
    const matchingName=existing.find(row=>row.name.toLowerCase()===name.toLowerCase());
    // Explicit codes and exact existing names identify rows. Search aliases do
    // not establish that categories can be merged during an import.
    const preset=materialCategories.find(row=>row.label.toLowerCase()===name.toLowerCase());
    const code=(values.code?.trim()||matchingName?.code||preset?.value||masterCode(name)).toUpperCase();
    if(!name||name.length>120){fail("Name must contain 1 to 120 characters.");continue;}
    if(!/^[A-Z0-9_][A-Z0-9_-]{0,99}$/.test(code)){fail("Code must contain up to 100 letters, numbers, underscores or hyphens.");continue;}
    const previous=byCode.get(code),active=values.active?.toLowerCase();
    const order=values.sortorder?Number(values.sortorder):previous?.sortOrder??0;
    if(active&&!['true','false','1','0','yes','no'].includes(active)){fail("Active must be true or false.");continue;}
    if(!Number.isInteger(order)||order<0||order>100000){fail("Sort order must be a whole number from 0 to 100000.");continue;}
    if(codes.has(code)||labels.has(name.toLowerCase())){fail("Duplicate name or code in this CSV.");continue;}
    if(existing.some(row=>row.name.toLowerCase()===name.toLowerCase()&&row.code.toUpperCase()!==code)){fail("This name already exists with a different code.");continue;}
    codes.add(code);labels.add(name.toLowerCase());
    rows.push({row:entry.row,name,code:previous?.code??code,sortOrder:order,active:active?['true','1','yes'].includes(active):previous?.active??true,action:previous?"update":"create"});
  }
  return {rows,errors,created:rows.filter(row=>row.action==="create").length,updated:rows.filter(row=>row.action==="update").length};
}

export async function categoryImportPlan(tx:Prisma.TransactionClient,tenantId:string,csv:string){
  const entries=await tx.masterItem.findMany({where:{tenantId,kind:"MATERIAL_CATEGORY"}});
  const plan=planCategoryImport(csv,entries);
  const deactivations=[];
  for(const row of plan.rows){const entry=entries.find(entry=>entry.code===row.code);if(entry?.active&&!row.active)deactivations.push({code:row.code,...await masterDependencies(entry,tx)});}
  return {...plan,versions:Object.fromEntries(entries.filter(entry=>plan.rows.some(row=>row.code===entry.code)).map(entry=>[entry.code,entry.updatedAt.toISOString()])),deactivations};
}
export async function applyCategoryImport(tx:Prisma.TransactionClient,tenantId:string,csv:string,actorId?:string,options:{acknowledgeDependencies?:boolean;versions?:Record<string,string>}={}){
  const plan=await categoryImportPlan(tx,tenantId,csv);
  if(plan.errors.length)throw new ApiError(422,"CATEGORY_IMPORT_INVALID","Fix the CSV errors before importing.",{rows:plan.errors});
  for(const {name,code,active,sortOrder} of plan.rows){
    const before=await tx.masterItem.findUnique({where:{tenantId_kind_code:{tenantId,kind:"MATERIAL_CATEGORY",code}}});
    if(before&&actorId){
      const metadata=readCatalogueMetadata(before.catalogue);
      if(before.name!==name)metadata.aliases=[...new Set([...(metadata.aliases??[]),before.name])];
      await updateMasterEntry(tx,before,actorId,{name,active,sortOrder,...(before.name!==name?{catalogue:metadata as Prisma.InputJsonValue}:{})},{acknowledgeDependencies:options.acknowledgeDependencies,expectedUpdatedAt:options.versions?.[code]});
    }
    else if(before)await tx.masterItem.update({where:{id:before.id},data:{name,active,sortOrder}});
    else {const after=await tx.masterItem.create({data:{...masterSeed(tenantId,"MATERIAL_CATEGORY",code,name),active,sortOrder}});if(actorId)await recordMasterChange(tx,actorId,null,after);}
  }
  return plan;
}
