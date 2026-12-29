import {catalogueRows,catalogueSelection} from "../profiles/catalogue.js";
import {Router, type Router as ExpressRouter} from "express";
import {z} from "zod";
import {prisma} from "../database/prisma.js";
import {requireRole, requireSession} from "../middleware/session.middleware.js";
import {activeMasters, ensureCatalog} from "../profiles/masters.js";
import {ApiError} from "../utils/api-error.js";
import {asyncHandler} from "../utils/async-handler.js";
import {parseInput} from "../helpers/parse-input.js";
import {sendSuccess} from "../helpers/api-response.js";
import {definitionInput} from "./specifications.js";
import {env} from "../config/env.js";
import type {Request} from "express";
import {categoryImportInput,categoryImportPlan,applyCategoryImport} from "./category-import.js";
import {materialBrowseGroupCodes} from "@the-property-pillar/contracts";

async function catalogueTenant(req:Request){
  if(req.session)return req.session.tenantId;
  const tenant=await prisma.tenant.findFirst({where:{id:env.PUBLIC_TENANT_ID,isDemo:false},select:{id:true}});
  if(!tenant)throw new ApiError(503,"CATALOGUE_UNAVAILABLE","The material catalogue is temporarily unavailable. Please retry.");
  return tenant.id;
}

export const materialCatalog: ExpressRouter = Router();
materialCatalog.get("/options",asyncHandler(async(req,res)=>{
  const tenantId=await catalogueTenant(req);
  const q=parseInput(z.object({kind:z.enum(["MATERIAL_CATEGORY","MATERIAL_SUBCATEGORY","MATERIAL_UNIT"]),materialGroup:z.enum(materialBrowseGroupCodes).optional(),parentId:z.string().max(100).optional(),country:z.string().regex(/^[A-Z]{2}$/).optional(),locale:z.string().max(12).default("en"),q:z.string().trim().max(120).default(""),cursor:z.string().max(100).optional()}),req.query);
  const rows=await catalogueRows(tenantId,[q.kind],{country:q.country,locale:q.locale,parentIds:q.parentId?[q.parentId]:undefined});
  const term=q.q.toLocaleLowerCase("en"),items=rows.filter(row=>(!q.materialGroup||row.materialGroup===q.materialGroup)&&[row.name,row.label,row.code,...row.aliases].some(value=>value.toLocaleLowerCase("en").includes(term))),start=q.cursor?items.findIndex(row=>row.id===q.cursor)+1:0;
  sendSuccess(res,{items:items.slice(start,start+50),next:items.length>start+50?items[start+49]!.id:null});
}));
materialCatalog.get("/specifications", asyncHandler(async (req, res) => {
  const tenantId=await catalogueTenant(req),role=req.session?.role;
  const q = parseInput(z.object({categoryId:z.string().min(1).max(100), subcategoryId:z.string().max(100).optional(), all:z.literal("1").optional()}), req.query);
  await ensureCatalog(tenantId);
  const admin = role === "ADMIN" && q.all;
  const items = await prisma.productSpecificationDefinition.findMany({
    where: {tenantId, categoryId:q.categoryId, ...(admin ? {} : {active:true}),
      ...(admin && !q.subcategoryId ? {} : {OR:[{subcategoryId:null}, ...(q.subcategoryId ? [{subcategoryId:q.subcategoryId}] : [])]})},
    orderBy:[{sortOrder:"asc"},{name:"asc"},{id:"asc"}],
  });
  sendSuccess(res,items);
}));

materialCatalog.get("/selection",asyncHandler(async (req,res)=>{
  const tenantId=await catalogueTenant(req);
  const q=parseInput(z.object({category:z.string().max(100).optional(),subcategoryId:z.string().max(100).optional(),unit:z.string().max(100).optional()}),req.query);
  await ensureCatalog(tenantId);
  const resolve=(kind:"MATERIAL_CATEGORY"|"MATERIAL_SUBCATEGORY"|"MATERIAL_UNIT",key?:string)=>key?catalogueSelection(tenantId,kind,key,{includeInactive:Boolean(req.session)}):null;
  const [category,subcategory,unit]=await Promise.all([resolve("MATERIAL_CATEGORY",q.category),resolve("MATERIAL_SUBCATEGORY",q.subcategoryId),resolve("MATERIAL_UNIT",q.unit)]);
  if(subcategory&&category&&subcategory.parentId!==category.id)throw new ApiError(422,"INVALID_SUBCATEGORY","Choose a subcategory belonging to the selected category.",{subcategoryId:["Choose a matching subcategory."]});
  sendSuccess(res,{category,subcategory,unit});
}));
materialCatalog.use(requireSession);
materialCatalog.post("/categories/import",requireRole("ADMIN"),asyncHandler(async(req,res)=>{
  const {csv,mode,acknowledgeDependencies,versions}=parseInput(categoryImportInput,req.body),tenantId=req.session!.tenantId;
  await ensureCatalog(tenantId);
  const plan=mode==="preview"?await categoryImportPlan(prisma,tenantId,csv):await prisma.$transaction(tx=>applyCategoryImport(tx,tenantId,csv,req.session!.userId,{acknowledgeDependencies,versions}),{timeout:30000});
  sendSuccess(res,{...plan,applied:mode==="apply"});
}));
const save = asyncHandler(async (req, res) => {
  const {tenantId} = req.session!;
  const id = typeof req.params.id === "string" ? req.params.id : undefined;
  const data = parseInput(definitionInput,req.body);
  await ensureCatalog(tenantId);
  const result = await prisma.$transaction(async tx => {
    if (!(await tx.masterItem.count({where:{id:data.categoryId,tenantId,kind:"MATERIAL_CATEGORY",...activeMasters("MATERIAL_CATEGORY")}})))
      throw new ApiError(422,"CATEGORY_INVALID","Choose an active material category.",{categoryId:["Choose an active category."]});
    if (data.subcategoryId && !(await tx.masterItem.count({where:{id:data.subcategoryId,tenantId,parentId:data.categoryId,kind:"MATERIAL_SUBCATEGORY",active:true}})))
      throw new ApiError(422,"SUBCATEGORY_INVALID","Choose a subcategory belonging to the category.",{subcategoryId:["Choose a matching subcategory."]});
    if (!id) return tx.productSpecificationDefinition.create({data:{...data,tenantId}});
    const [locked] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM "ProductSpecificationDefinition" WHERE id=${id} AND "tenantId"=${tenantId} FOR UPDATE`;
    if (!locked) throw new ApiError(404,"NOT_FOUND","Specification not found.");
    const original = await tx.productSpecificationDefinition.findUniqueOrThrow({where:{id},include:{_count:{select:{values:true}}}});
    if (original._count.values && (original.fieldType !== data.fieldType || original.categoryId !== data.categoryId ||
      original.subcategoryId !== (data.subcategoryId ?? null) || original.unit !== (data.unit ?? null) || original.options.some(o=>!data.options.includes(o))))
      throw new ApiError(409,"SPECIFICATION_IN_USE","Products use this definition. Deactivate it and add a new definition to change its meaning.");
    return tx.productSpecificationDefinition.update({where:{id},data:{...data,subcategoryId:data.subcategoryId ?? null,unit:data.unit ?? null}});
  });
  sendSuccess(res,result,id ? 200 : 201);
});
materialCatalog.post("/specifications",requireRole("ADMIN"),save);
materialCatalog.put("/specifications/:id",requireRole("ADMIN"),save);
