/** Synthetic tenant only: checks public websocket delivery, routing and cleanup without SMS/email. */
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {io} from "socket.io-client";
import {prisma as db} from "../src/database/prisma.ts";
import {env} from "../src/config/env.ts";
import {sessionService} from "../src/services/session.service.ts";
if(!["localhost","127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname)||!env.REDIS_URL||!env.SKILLED_WORKER_INSTANT_SERVICE_ENABLED)throw Error("Configured local production services required");
const tenant=await db.tenant.create({data:{name:"Isolated production live verification"}}),sockets=[],site="https://thepropertypillar.com",api="http://127.0.0.1:4301/api/v1";
let buyer,worker,serviceId;
async function actor(role){
 let phone;for(let value=50;value<99;value++){const candidate="+120255501"+value;if(!await db.user.findUnique({where:{phone:candidate}})){phone=candidate;break;}}assert(phone);
 const user=await db.user.create({data:{tenantId:tenant.id,role,fullName:"Isolated tracking "+role,phone,phoneVerifiedAt:new Date(),passwordHash:"isolated-runtime-fixture"}});
 const issued=await sessionService.issue({tenantId:tenant.id,userId:user.id,role,passwordHash:user.passwordHash});return {...user,cookie:env.SESSION_COOKIE_NAME+"="+issued.token};
}
async function call(who,path,body){const response=await fetch(api+path,{method:body===undefined?"GET":"POST",headers:{Cookie:who.cookie,Origin:site,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)}),value=await response.json();assert(response.ok,JSON.stringify(value.error));return value.data;}
async function connect(who){const socket=io(site+"/services",{path:"/api/v1/services/socket.io",transports:["websocket"],reconnection:false,extraHeaders:{Cookie:who.cookie,Origin:site}});sockets.push(socket);await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error("Public socket connection timeout")),15000);socket.once("connect",()=>{clearTimeout(timeout);resolve();});socket.once("connect_error",error=>{clearTimeout(timeout);reject(error);});});return socket;}
const ack=(socket,event,body)=>new Promise((resolve,reject)=>socket.timeout(12000).emit(event,body,(error,result)=>error?reject(error):result?.ok?resolve(result.data):reject(Error(JSON.stringify(result?.error)))));
try{
 buyer=await actor("BUYER");worker=await actor("BLUE_COLLAR_WORKER");
 await db.domainProfile.create({data:{userId:worker.id,role:"BLUE_COLLAR_WORKER",verification:"VERIFIED",workerProfile:{create:{travel:true,latitude:30.3305,longitude:76.865,workerAddress:"Synthetic road test origin",rate:300,currency:"INR",rateType:"Hourly"}}}});
 await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:worker.id,collection:"WORKER_PROFILES",status:"AVAILABLE",publicAt:new Date(),title:"Synthetic service worker",data:{city:"Ambala",countryCode:"IN",trade:"Carpenter",publicContactConsent:true}}});
 const address=await call(buyer,"/account/addresses",{name:buyer.fullName,mobile:buyer.phone,addressLine1:"Synthetic route destination, Ambala Cantt",addressLine2:"Gobind Nagar",landmark:"Public road test point",city:"Ambala",state:"Haryana",countryCode:"IN",postalCode:"133001",latitude:30.3365,longitude:76.8666,accuracy:null,pinConfirmed:true,source:"MANUAL",isDefault:false});
 const created=await call(buyer,"/skilled-worker-services/contact",{workerId:worker.id,source:"HIRE",idempotencyKey:randomUUID(),request:{mode:"INSTANT",addressId:address.id,addressUpdatedAt:address.updatedAt,workType:"Synthetic live verification",description:"Isolated configuration check; no real job or customer.",contactName:address.name,contactPhone:address.mobile,destinationAddress:address.addressLine1,city:address.city,locality:address.addressLine2,destinationSource:"MANUAL",destinationConfirmed:true,shareAddressConsent:true}});serviceId=created.service.id;
 await call(worker,"/skilled-worker-services/"+serviceId+"/accept",{consent:true,startingLocation:{latitude:30.3305,longitude:76.865,address:"Synthetic route origin, Ambala Cantt",confirmed:true}});
 const customer=await connect(buyer),publisher=await connect(worker);await ack(customer,"service:subscribe",{serviceId});await ack(publisher,"service:subscribe",{serviceId});
 const received=[];customer.on("service:location:updated",data=>received.push(data));
 const publisherKey=randomUUID(),fix={latitude:30.3305,longitude:76.865,accuracy:10,speed:null,heading:null,deviceAt:Date.now(),sequence:1};
 await call(worker,"/skilled-worker-services/"+serviceId+"/start",{consent:true,publisherKey,initialFix:fix,transportMode:"DRIVE"});
 const current=await call(worker,"/skilled-worker-services/"+serviceId);assert.equal(current.status,"EN_ROUTE");
 const moved={...fix,latitude:30.3308,longitude:76.8652,deviceAt:Date.now(),sequence:2};
 await ack(publisher,"service:location:update",{serviceId,trackingId:current.tracking.id,trackingVersion:current.tracking.version,publisherKey,fix:moved});
 let snapshot;for(let attempt=0;attempt<30;attempt++){snapshot=await call(buyer,"/skilled-worker-services/"+serviceId+"/tracking");if(snapshot.route&&received.some(event=>event.point?.sequence===2))break;await new Promise(resolve=>setTimeout(resolve,400));}
 assert(received.some(event=>event.point?.sequence===2));assert.equal(snapshot.point.latitude,moved.latitude);assert(snapshot.route?.geometry.coordinates.length>2);
 await call(buyer,"/skilled-worker-services/"+serviceId+"/cancel",{reason:"Synthetic live configuration verification complete"});
 console.log(JSON.stringify({passed:true,publicAuthenticatedWebsocket:true,realTimeCustomerDelivery:true,privateRedis:true,regionalRoadRoute:true,serviceCancelled:true,physicalGpsTest:false}));
}finally{
 for(const socket of sockets)socket.disconnect();
 if(serviceId&&buyer)try{const row=await db.skilledWorkerService.findUnique({where:{id:serviceId},select:{status:true}});if(row&&!["COMPLETED","CANCELLED","REJECTED"].includes(row.status))await call(buyer,"/skilled-worker-services/"+serviceId+"/cancel",{reason:"Clean up isolated runtime test"});}catch{}
 await db.advertiserReview.deleteMany({where:{tenantId:tenant.id}});await db.skilledServiceDelivery.deleteMany({where:{service:{tenantId:tenant.id}}});await db.skilledServiceTracking.deleteMany({where:{service:{tenantId:tenant.id}}});await db.skilledWorkerService.deleteMany({where:{tenantId:tenant.id}});await db.workspaceItem.deleteMany({where:{tenantId:tenant.id}});await db.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});await db.productSpecificationDefinition.deleteMany({where:{tenantId:tenant.id}});await db.tenant.delete({where:{id:tenant.id}});await db.$disconnect();
}
