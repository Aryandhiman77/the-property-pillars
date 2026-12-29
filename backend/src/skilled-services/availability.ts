import {Prisma} from "@prisma/client";
import {activeStatuses} from "./security.js";

/** Booking state stays separate from the provider's optional availability preference. */
export async function syncWorkerAvailability(tx:Prisma.TransactionClient, service:{tenantId:string;workerId:string;workerProfileId:string}) {
  const booked=Boolean(await tx.skilledWorkerService.count({where:{tenantId:service.tenantId,workerId:service.workerId,status:{in:activeStatuses}}}));
  const profile=await tx.workerProfile.update({where:{profileId:service.workerProfileId},data:{availability:booked?"Busy":"Available Now"},select:{availabilityPreference:true}});
  const busy=booked||profile.availabilityPreference==='Busy';
  const listings=await tx.workspaceItem.findMany({where:{tenantId:service.tenantId,ownerId:service.workerId,collection:"WORKER_PROFILES",status:{in:["AVAILABLE","BUSY"]}},select:{id:true,status:true,data:true}});
  for(const listing of listings){
    const data=listing.data&&typeof listing.data==="object"&&!Array.isArray(listing.data)?listing.data as Prisma.JsonObject:{};
    const status=busy?"BUSY":"AVAILABLE";
    if(listing.status===status&&data.availableNow===!busy&&data.availableFrom==null)continue;
    await tx.workspaceItem.update({where:{id:listing.id},data:{status,data:{...data,availableNow:!busy,availableFrom:null}}});
  }
  return busy;
}
