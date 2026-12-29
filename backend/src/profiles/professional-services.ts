import {Router,type Router as ExpressRouter} from "express";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {listingCurrencyCodes,professionalOfferAvailability,professionalOfferPricing,catalogueSupports} from "@the-property-pillar/contracts";
import {prisma} from "../database/prisma.js";
import {env} from "../config/env.js";
import {requireSession,requireRole} from "../middleware/session.middleware.js";
import {asyncHandler} from "../utils/async-handler.js";
import {ApiError} from "../utils/api-error.js";
import {sendSuccess} from "../helpers/api-response.js";
import type {AuthSessionContext} from "../types/auth.js";
import {catalogueSelection} from "./catalogue.js";
import {parseInput} from "../helpers/parse-input.js";
import {readCatalogueMetadata} from "./catalogue-metadata.js";

type Tx=Prisma.TransactionClient;
const invalid=(field:string,message:string)=>new ApiError(422,"INVALID_PROFESSIONAL_SERVICE",message,{[field]:[message]});
const missing=()=>new ApiError(404,"PROFESSIONAL_SERVICE_NOT_FOUND","This professional service is unavailable.");
const name=z.string().trim().min(1).max(160);
export const professionalOfferInput=z.object({name,categoryId:name,subcategoryId:name.nullish(),summary:z.string().trim().max(600).nullish(),
  description:z.string().trim().max(3000).nullish(),pricingModel:z.enum(professionalOfferPricing).default("ON_REQUEST"),
  startingPrice:z.number().finite().positive().max(1e15).nullish(),maximumPrice:z.number().finite().positive().max(1e15).nullish(),
  currency:z.enum(listingCurrencyCodes as [string,...string[]]).nullish(),pricingUnit:z.enum(["Per consultation","Per visit","Per hour","Per project"]).nullish(),
  availability:z.enum(professionalOfferAvailability).nullish(),remote:z.boolean().default(false),revision:z.number().int().nonnegative().default(0),
}).strict().superRefine((value,ctx)=>{
  if(value.pricingModel!=="ON_REQUEST"&&(!value.startingPrice||!value.currency))ctx.addIssue({code:"custom",path:["startingPrice"],message:"Enter a positive charge and its currency."});
  if(value.pricingModel==="RANGE"&&(value.maximumPrice==null||value.maximumPrice<(value.startingPrice??0)))ctx.addIssue({code:"custom",path:["maximumPrice"],message:"Enter a valid maximum charge."});
});
export function publicProfessionalServiceWhere(tenantId:string):Prisma.ProfessionalServiceWhereInput{
 return {tenantId,status:"PUBLISHED",category:{kind:"PROFESSIONAL_CATEGORY",active:true,tenantId},
  OR:[{subcategoryId:null},{subcategory:{kind:"PROFESSIONAL_SUBCATEGORY",active:true,parent:{active:true},tenantId}}],
  profile:{profile:{role:"PROFESSIONAL",verification:"VERIFIED",user:{tenantId,role:"PROFESSIONAL",status:"ACTIVE",tenant:{isDemo:false},ownedItems:{some:{tenantId,collection:"SERVICE_PROFILES",status:"PUBLISHED",publicAt:{not:null}}}}}}};
}
async function profileAccess(tx:Tx,s:AuthSessionContext,profileId:string){
 if(!["PROFESSIONAL","ADMIN"].includes(s.role))throw new ApiError(403,"PROFESSIONAL_ROLE_REQUIRED","Professional access is required.");
 const profile=await tx.domainProfile.findFirst({where:{id:profileId,role:"PROFESSIONAL",user:{tenantId:s.tenantId,role:"PROFESSIONAL",status:"ACTIVE"},...(s.role==="ADMIN"?{}:{userId:s.userId})},select:{id:true,userId:true,choices:{where:{field:"country"},select:{master:{select:{code:true}}}}}});
 if(!profile)throw missing();return profile;
}
async function checkCategory(tx:Tx,tenantId:string,categoryId:string,subcategoryId?:string|null,country?:string){
 const category=await catalogueSelection(tenantId,"PROFESSIONAL_CATEGORY",categoryId,{country,purpose:"HIRE"},tx);
 if(!category)throw invalid("categoryId","Choose an active primary service supported by the business.");
 if(subcategoryId){const sub=await catalogueSelection(tenantId,"PROFESSIONAL_SUBCATEGORY",subcategoryId,{country,purpose:"HIRE"},tx);if(!sub||sub.parentId!==category.id)throw invalid("subcategoryId","Choose a specialisation belonging to this service.");}
 return category.id;
}
export async function saveProfessionalService(tx:Tx,s:AuthSessionContext,profileId:string,input:unknown,id?:string){
 const profile=await profileAccess(tx,s,profileId);const value=parseInput(professionalOfferInput,input);
 const categoryId=await checkCategory(tx,s.tenantId,value.categoryId,value.subcategoryId,profile.choices[0]?.master.code);
 const {revision,...fields}=value;
 const data={...fields,categoryId,subcategoryId:fields.subcategoryId??null,
  startingPrice:fields.pricingModel==="ON_REQUEST"?null:fields.startingPrice,maximumPrice:fields.pricingModel==="RANGE"?fields.maximumPrice:null,
  currency:fields.pricingModel==="ON_REQUEST"?null:fields.currency,status:"DRAFT",reviewNote:null};
 if(id){const result=await tx.professionalService.updateMany({where:{id,profileId,tenantId:s.tenantId,revision},data:{...data,revision:{increment:1}}});if(!result.count)throw new ApiError(409,"PROFESSIONAL_SERVICE_CHANGED","Reload this service before saving.");}
 else return tx.professionalService.create({data:{...data,tenantId:s.tenantId,profileId}});
 return tx.professionalService.findUniqueOrThrow({where:{id:id!}});
}
export async function reviewProfessionalService(tx:Tx,s:AuthSessionContext,id:string,revision:number,status:"PENDING_REVIEW"|"PUBLISHED"|"PAUSED",note?:string){
 const row=await tx.professionalService.findFirst({where:{id,tenantId:s.tenantId}});if(!row)throw missing();const profile=await profileAccess(tx,s,row.profileId);
 if(status==="PUBLISHED"&&s.role!=="ADMIN")throw new ApiError(403,"ADMIN_REQUIRED","Business approval is required before this additional service goes live.");
 if(status!=="PAUSED"){
  await checkCategory(tx,s.tenantId,row.categoryId??"",row.subcategoryId,profile.choices[0]?.master.code);
  const payload={name:row.name,categoryId:row.categoryId,subcategoryId:row.subcategoryId,summary:row.summary,description:row.description,pricingModel:row.pricingModel??"ON_REQUEST",startingPrice:row.startingPrice?.toNumber(),maximumPrice:row.maximumPrice?.toNumber(),currency:row.currency,pricingUnit:row.pricingUnit,availability:row.availability,remote:row.remote,revision};
  parseInput(professionalOfferInput,payload);
 }
 if(status==="PUBLISHED"){
  if(row.status!=="PENDING_REVIEW")throw invalid("status","Submit this service for review first.");
  const eligible=await tx.domainProfile.count({where:{id:row.profileId,role:"PROFESSIONAL",verification:"VERIFIED",user:{tenantId:s.tenantId,status:"ACTIVE",ownedItems:{some:{tenantId:s.tenantId,collection:"SERVICE_PROFILES",status:"PUBLISHED",publicAt:{not:null}}}}}});
  if(!eligible)throw invalid("status","Verify the provider and publish its professional listing before activating additional services.");
 }
 const updated=await tx.professionalService.updateMany({where:{id,tenantId:s.tenantId,revision},data:{status,reviewNote:note??null,revision:{increment:1}}});
 if(!updated.count)throw new ApiError(409,"PROFESSIONAL_SERVICE_CHANGED","Reload this service before reviewing.");
 return tx.professionalService.findUniqueOrThrow({where:{id}});
}
export async function publicProfessionalServices(tenantId:string,listingId:string,tx:Tx=prisma){
 const listing=await tx.workspaceItem.findFirst({where:{id:listingId,tenantId,tenant:{isDemo:false},collection:"SERVICE_PROFILES",status:"PUBLISHED",publicAt:{not:null},owner:{role:"PROFESSIONAL",status:"ACTIVE"}},select:{ownerId:true}});
 if(!listing?.ownerId)return [];
 const rows=await tx.professionalService.findMany({
  where:{...publicProfessionalServiceWhere(tenantId),profile:{profile:{userId:listing.ownerId,verification:"VERIFIED",user:{tenantId,role:"PROFESSIONAL",status:"ACTIVE"}}}},
  orderBy:[{name:"asc"},{id:"asc"}],
  select:{id:true,name:true,summary:true,categoryId:true,
   category:{select:{name:true,code:true,catalogue:true}},subcategory:{select:{name:true,catalogue:true}},
   profile:{select:{profile:{select:{choices:{where:{field:"country"},select:{master:{select:{code:true}}}}}}}},
   pricingModel:true,startingPrice:true,maximumPrice:true,currency:true,pricingUnit:true,availability:true,remote:true}
 });
 return rows.filter(row=>professionalOfferSupportsCountry(row.category?.catalogue,row.subcategory?.catalogue,row.profile.profile.choices[0]?.master.code)).map(({profile,category,subcategory,...row})=>{void profile;return {...row,category:category?{name:category.name,code:category.code}:null,subcategory:subcategory?{name:subcategory.name}:null};});
}
export function professionalOfferSupportsCountry(category:unknown,subcategory:unknown,country?:string){return catalogueSupports(readCatalogueMetadata(category),country,"HIRE")&&catalogueSupports(readCatalogueMetadata(subcategory),country,"HIRE");}
export async function assertProfessionalEnquiryService(tx:Tx,tenantId:string,listingId:string,data:Record<string,unknown>){
 if(!data.professionalServiceId)return;
 const offered=(await publicProfessionalServices(tenantId,listingId,tx)).find(row=>row.id===data.professionalServiceId);
 if(!offered)throw invalid("professionalServiceId","Choose a currently supported service offered by this provider.");
 data.serviceType=offered.name;
}
export const professionalServicesRouter:ExpressRouter=Router();
const r=professionalServicesRouter;
r.use((_req,res,next)=>{res.set("Cache-Control","private, no-store");next();});
r.get("/public/professionals/:id/services",asyncHandler(async(req,res)=>{res.set("Cache-Control","no-store");sendSuccess(res,await publicProfessionalServices(req.session?.tenantId??env.PUBLIC_TENANT_ID,String(req.params.id)));}));
r.get("/profiles/professional-services",requireSession,requireRole("PROFESSIONAL","ADMIN"),asyncHandler(async(req,res)=>{
 const s=req.session!,status=typeof req.query.status==="string"?req.query.status:undefined;
 sendSuccess(res,await prisma.professionalService.findMany({where:{tenantId:s.tenantId,...(status?{status}:{}),...(s.role==="ADMIN"?{}:{profile:{profile:{userId:s.userId}}})},orderBy:[{updatedAt:"desc"},{id:"asc"}],take:100,include:{category:{select:{name:true}},subcategory:{select:{name:true}},profile:{select:{profile:{select:{user:{select:{fullName:true}}}}}}}}));
}));
r.post("/profiles/professional-services/:profileId",requireSession,requireRole("PROFESSIONAL"),asyncHandler(async(req,res)=>sendSuccess(res,await prisma.$transaction(tx=>saveProfessionalService(tx,req.session!,String(req.params.profileId),req.body)),201)));
r.patch("/profiles/professional-services/:profileId/:id",requireSession,requireRole("PROFESSIONAL"),asyncHandler(async(req,res)=>sendSuccess(res,await prisma.$transaction(tx=>saveProfessionalService(tx,req.session!,String(req.params.profileId),req.body,String(req.params.id))))));
r.post("/profiles/professional-services/:id/state",requireSession,requireRole("PROFESSIONAL","ADMIN"),asyncHandler(async(req,res)=>{const value=parseInput(z.object({revision:z.number().int().nonnegative(),status:z.enum(["PENDING_REVIEW","PUBLISHED","PAUSED"]),note:z.string().trim().max(1000).optional()}).strict(),req.body);sendSuccess(res,await prisma.$transaction(tx=>reviewProfessionalService(tx,req.session!,String(req.params.id),value.revision,value.status,value.note)));}));
