import type {Prisma} from "@prisma/client";
import {prisma} from "../database/prisma.js";
const text=(value:unknown)=>typeof value==="string"?value.trim():"";
const records=(value:unknown)=>Array.isArray(value)?value.filter((row):row is Record<string,unknown>=>Boolean(row&&typeof row==="object"&&!Array.isArray(row))):[];
/** Public metadata only: proof file IDs, private numbers and documents stay private. */
export async function professionalPublicDetails(tenantId:string,userId:string,tx:Prisma.TransactionClient=prisma){
 const row=await tx.professionalProfile.findFirst({where:{profile:{userId,role:"PROFESSIONAL",verification:{notIn:["REJECTED","SUSPENDED"]},user:{tenantId,role:"PROFESSIONAL",status:"ACTIVE"}}},select:{serviceFocus:true,availability:true,qualifications:true,certifications:true}});
 if(!row)return undefined;
 const qualifications=records(row.qualifications),ids=qualifications.map(value=>text(value.type)).filter(Boolean);
 const masters=ids.length?await tx.masterItem.findMany({where:{tenantId,kind:"QUALIFICATION",id:{in:ids}},select:{id:true,name:true}}):[];
 return {serviceDetails:row.serviceFocus,availability:row.availability,
  qualifications:qualifications.map(value=>[masters.find(master=>master.id===value.type)?.name||text(value.type),text(value.institution),typeof value.year==="number"?String(value.year):""].filter(Boolean).join(" · ")).filter(Boolean),
  credentials:records(row.certifications).map(value=>[text(value.type),text(value.authority)].filter(Boolean).join(" · ")).filter(Boolean)};
}
