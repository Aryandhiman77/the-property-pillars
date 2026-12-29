import {Router} from "express";
import {z} from "zod";
import {catalogueModules,type CatalogueModule,materialBrowseGroupCodes} from "@the-property-pillar/contracts";
import {prisma} from "../database/prisma.js";
import {env} from "../config/env.js";
import {asyncHandler} from "../utils/async-handler.js";
import {ApiError} from "../utils/api-error.js";
import {sendSuccess} from "../helpers/api-response.js";
import {catalogueOptionKinds,catalogueRows,selectCatalogueEntry} from "./catalogue.js";
import type {Request} from "express";

async function tenant(req:Request){
 if(!req.path.startsWith("/public/")&&req.session)return req.session.tenantId;
 const row=await prisma.tenant.findFirst({where:{id:env.PUBLIC_TENANT_ID,isDemo:false},select:{id:true}});
 if(!row)throw new ApiError(503,"CATALOGUE_UNAVAILABLE","The catalogue is temporarily unavailable.");return row.id;
}
const moduleInput=z.enum(Object.keys(catalogueModules) as [CatalogueModule,...CatalogueModule[]]);
const query=z.object({module:moduleInput.optional(),kind:z.enum(catalogueOptionKinds).optional(),materialGroup:z.enum(materialBrowseGroupCodes).optional(),parentId:z.string().max(100).optional(),parentIds:z.string().max(6500).optional(),country:z.string().regex(/^[A-Z]{2}$/).optional(),purpose:z.string().max(30).optional(),locale:z.string().max(12).default("en"),q:z.string().trim().max(160).default(""),cursor:z.string().max(100).optional(),limit:z.coerce.number().int().min(1).max(250).default(100)});
export const catalogueRouter=Router();
catalogueRouter.get(["/public/catalogue","/catalogue/options"],asyncHandler(async(req,res)=>{
 const input=query.parse(req.query),kinds=input.kind?[input.kind]:catalogueModules[input.module??"properties"];
 if(input.module&&input.kind&&!(catalogueModules[input.module] as readonly string[]).includes(input.kind))throw new ApiError(422,"INVALID_CATEGORY_MODULE","Choose a category kind from this module.");
 const parents=input.parentIds?.split(",").filter(Boolean)|| (input.parentId?[input.parentId]:undefined);
 const rows=await catalogueRows(await tenant(req),kinds,{country:input.country,purpose:input.purpose,locale:input.locale,parentIds:parents});
 const choices=rows.filter(row=>!row.legacyAliasOf&&(!input.materialGroup||row.materialGroup===input.materialGroup));
 const term=input.q.toLocaleLowerCase("en"),filtered=term?choices.filter(row=>[row.name,row.label,row.code,row.slug,...row.aliases].some(value=>value.toLocaleLowerCase("en").includes(term))):choices;
 const offset=input.cursor?filtered.findIndex(row=>row.id===input.cursor)+1:0;
 if(input.cursor&&!offset)throw new ApiError(422,"INVALID_CURSOR","Refresh the catalogue choices and retry.");
 const items=filtered.slice(offset,offset+input.limit),next=offset+input.limit<filtered.length?items.at(-1)!.id:null;
 sendSuccess(res,{items,next,total:filtered.length});
}));
catalogueRouter.get("/public/catalogue/:id",asyncHandler(async(req,res)=>{
 const input=query.parse(req.query),kinds=input.kind?[input.kind]:catalogueModules[input.module??"properties"],tenantId=await tenant(req);
 const rows=await catalogueRows(tenantId,kinds,{country:input.country,purpose:input.purpose,locale:input.locale});
 const matches=kinds.map(kind=>selectCatalogueEntry(rows.filter(row=>row.kind===kind),String(req.params.id))).filter(Boolean);
 if(matches.length!==1)throw new ApiError(matches.length?422:404,matches.length?"AMBIGUOUS_CATEGORY":"CATEGORY_NOT_FOUND",matches.length?"Choose a category kind.":"Category not found.");
 sendSuccess(res,matches[0]);
}));
