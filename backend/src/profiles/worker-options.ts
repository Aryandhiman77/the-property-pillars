import {workerRates,workerRateBasis} from "@the-property-pillar/contracts";
import {ApiError} from "../utils/api-error.js";
import type {Prisma} from "@prisma/client";
export function assertWorkerAvailabilityPreference(preference:string|null|undefined,mode:string){
 if(preference==="Busy"&&mode==="INSTANT")throw new ApiError(409,"WORKER_BUSY","This worker is busy. Choose a normal enquiry explicitly, or another worker.");
}
export function validateWorkerOptions(values:Record<string,unknown>,changed:Record<string,unknown>=values){
 const fail=(key:string,message:string)=>{throw new ApiError(422,"INVALID_PROFILE",message,{[key]:[message]});};
 if((Object.hasOwn(changed,"workerType")||Object.hasOwn(changed,"teamSize"))&&values.workerType==="Team"&&values.teamSize!=null&&(!Number.isInteger(values.teamSize)||Number(values.teamSize)<1||Number(values.teamSize)>10000))fail("teamSize","Enter a team size from 1 to 10,000.");
 if(Object.hasOwn(changed,"radius")&&values.radius!=null&&(!(Number(values.radius)>0)||Number(values.radius)>10000))fail("radius","Enter a service radius from 0 to 10,000 km, excluding zero.");
 if(!Object.hasOwn(changed,"rates")&&!Object.hasOwn(changed,"rateType"))return;
 const rates=workerRates(values.rates);
 if(Array.isArray(values.rates)&&rates.length!==values.rates.length)fail("rates","Every rate needs a positive amount, a currency and its own rate basis.");
 if(new Set(rates.map(rate=>rate.basis)).size!==rates.length)fail("rates","Enter only one rate for each hourly, daily, weekly, job, contract or service basis.");
 if(rates.some(rate=>rate.basis===workerRateBasis(values.rateType)))fail("rates","This basis already has a primary rate. Edit that rate or choose a different basis.");
}
export async function workerPublicDetails(tx:Prisma.TransactionClient,tenantId:string,userId:string){
 const profile=await tx.workerProfile.findFirst({where:{profile:{userId,role:"BLUE_COLLAR_WORKER",verification:{not:"SUSPENDED"},user:{tenantId,role:"BLUE_COLLAR_WORKER",status:"ACTIVE"}}},select:{workerType:true,teamSize:true,rates:true,radius:true,availabilityPreference:true,profile:{select:{choices:{where:{field:"additionalTrades"},select:{master:{select:{id:true,name:true}}}}}}}});
 if(!profile)return {};
 return {workerType:profile.workerType,teamSize:profile.workerType==="Team"?profile.teamSize:null,rates:workerRates(profile.rates),radius:profile.radius,availability:profile.availabilityPreference||"Available Now",busy:profile.availabilityPreference==="Busy",additionalSkills:profile.profile.choices.map(choice=>({id:choice.master.id,name:choice.master.name}))};
}
