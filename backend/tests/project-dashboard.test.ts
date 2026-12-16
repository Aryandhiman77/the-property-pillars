import assert from "node:assert/strict";
import {test} from "node:test";
import express from "express";
import request from "supertest";
import {prisma} from "../src/database/prisma.js";
import {projectsRouter} from "../src/projects/router.js";
import {workspaceRouter} from "../src/workspace/router.js";
import {ApiError} from "../src/utils/api-error.js";
import type {AuthSessionContext} from "../src/types/auth.js";
import {propertyTypeKey, propertyTypeLabel, propertyTypesByCategory} from "@the-property-pillar/contracts";
import {nearestDeliveryCity, getDeliveryCityCentre, findDeliveryCities} from "../src/locations/delivery-cities.js";
import {profileLocations} from "../src/profiles/places.js";
import {env} from "../src/config/env.js";

test("Apartment / Flat has one option and legacy values keep their canonical key",()=>{
  assert.equal(propertyTypesByCategory.RESIDENTIAL.filter(name=>propertyTypeKey(name)==="APARTMENT").length,1);
  for(const name of ["Apartment","Flat","APARTMENT / FLAT"]){assert.equal(propertyTypeKey(name),"APARTMENT");assert.equal(propertyTypeLabel(name),"Apartment / Flat");}
});
test("device location resolves a nearby catalog city without a geocoding API token",()=>{
  const city=findDeliveryCities("Ambala","IN","Haryana")[0]!;
  const centre=getDeliveryCityCentre(city.id)!;
  const nearby=nearestDeliveryCity(centre.latitude,centre.longitude);
  assert.equal(nearby?.countryCode,"IN");assert.equal(nearby?.region,"Haryana");
  assert.equal(nearestDeliveryCity(0,0),undefined);
});
test("project archive retains the record, validates revision and owner, and archived listing is scoped",async t=>{
  function stub(target:any, key:string, replacement:any) {const original=target[key];target[key]=replacement;t.after(()=>{target[key]=original;});}
  const app=express();app.use(express.json());
  app.use((req,_res,next)=>{req.session={sessionId:"test",tenantId:"tenant-a",userId:req.get("x-test-user")||"builder-a",role:req.get("x-test-role")||"BUILDER",name:"Test"} as AuthSessionContext;next();});
  app.use("/builder-projects",projectsRouter);app.use(workspaceRouter);
  app.use((error:ApiError,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{res.status(error.statusCode||500).json({error:{code:error.code,message:error.message}});});
  const row={id:"project-a",name:"Green Heights",tenantId:"tenant-a",revision:4,moderation:"DRAFT",publication:"UNPUBLISHED",workspace:{status:"DRAFT",ownerId:"builder-a"},builderProfile:{profile:{verification:"NOT_SUBMITTED"}}};
  const updates:unknown[]=[],events:unknown[]=[];
  stub(prisma,"$transaction",(operation:any)=>typeof operation==="function"?operation(prisma):Promise.all(operation));
  stub(prisma,"$queryRaw",async()=>[]);
  stub(prisma.builderProject,"findFirst",async(args:any)=>args.where.builderProfile?.profile.userId&&args.where.builderProfile.profile.userId!=="builder-a"?null:row);
  stub(prisma.builderProject,"update",async(args:any)=>{updates.push(args);return row;});
  stub(prisma.workspaceItem,"update",async(args:any)=>{updates.push(args);return {};});
  stub(prisma.workspaceEvent,"create",async(args:any)=>{events.push(args);return {};});
  await request(app).post("/builder-projects/project-a/review").send({revision:3,status:"ARCHIVED"}).expect(409);
  await request(app).post("/builder-projects/project-a/review").set("x-test-user","other-builder").send({revision:4,status:"ARCHIVED"}).expect(404);
  await request(app).post("/builder-projects/project-a/review").set("x-test-role","DEALER").send({revision:4,status:"ARCHIVED"}).expect(403);
  assert.equal(updates.length,0);
  await request(app).post("/builder-projects/project-a/review").send({revision:4,status:"ARCHIVED"}).expect(200);
  assert.ok(updates.some((entry:any)=>entry.data.moderation==="ARCHIVED"&&entry.data.publication==="ARCHIVED"));
  assert.ok(updates.some((entry:any)=>entry.data.status==="ARCHIVED"&&entry.data.publicAt===null));
  assert.ok(events.some((entry:any)=>entry.data.action==="PROJECT_ARCHIVED"));
  let archivedScope:any;
  stub(prisma.workspaceItem,"count",async(args:any)=>{archivedScope=args.where;return 1;});
  const archivedOn=new Date("2026-12-03T10:00:00Z"), updatedOn=new Date("2026-12-04T10:00:00Z");
  stub(prisma.workspaceItem,"findMany",async()=>[{id:"project-a",title:"Green Heights",collection:"BUILDER_PROJECTS",status:"ARCHIVED",createdAt:new Date(),updatedAt:updatedOn,events:[{createdAt:archivedOn}]}]);
  const result=await request(app).get("/workspace/archived").expect(200);
  assert.equal(result.body.data.items[0].title,"Green Heights");assert.equal(archivedScope.tenantId,"tenant-a");assert.equal(archivedScope.status,"ARCHIVED");
  assert.equal(result.body.data.items[0].archivedAt,archivedOn.toISOString());
  assert.deepEqual(archivedScope.OR,[{ownerId:"builder-a"},{targetUserId:"builder-a"}]);
  await request(app).get("/workspace/archived").set("x-test-role","ADMIN").expect(200);assert.equal(archivedScope.OR,undefined);
  const latestChange=new Date("2026-12-04T12:00:00Z");
  stub(prisma.builderProject,"count",async()=>1);
  stub(prisma.builderProject,"findMany",async()=>[{...row,workspace:{updatedAt:archivedOn,events:[{createdAt:latestChange}]}}]);
  const projects=await request(app).get("/builder-projects").expect(200);
  assert.equal(projects.body.data.items[0].updatedAt,latestChange.toISOString());
});
test("PIN and token-free geolocation return the canonical country/state/city hierarchy",async t=>{
  function stub(target:any,key:string,replacement:any){const original=target[key];target[key]=replacement;t.after(()=>{target[key]=original;});}
  const token=env.MAPBOX_GEOCODING_TOKEN;env.MAPBOX_GEOCODING_TOKEN=undefined;t.after(()=>{env.MAPBOX_GEOCODING_TOKEN=token;});
  let saved:any[]=[];
  // This address test assumes the catalog is already prepared; never seed a DB.
  stub(prisma.tenant,"findUniqueOrThrow",async()=>({masterCatalogVersion:Number.MAX_SAFE_INTEGER}));
  stub(prisma,"$transaction",(operation:any)=>operation(prisma));
  stub(prisma.masterItem,"createMany",async(args:any)=>{saved=args.data;return {count:saved.length};});
  stub(prisma.masterItem,"findMany",async()=>saved.map(row=>({...row,active:true})));
  const app=express();app.use(express.json());app.use((req,_res,next)=>{req.session={tenantId:"tenant-a",userId:"builder-a",role:"BUILDER",sessionId:"test",name:"Builder"};next();});app.use(profileLocations);
  app.use((error:ApiError,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{res.status(error.statusCode||500).json({error:{message:error.message}});});
  const response=await request(app).post("/resolve").send({countryCode:"IN",state:"Haryana",city:"Ambala",locality:"Sector 3",postalCode:"134003"}).expect(200);
  const items=response.body.data.items;
  assert.deepEqual(items.map((item:any)=>item.kind),["COUNTRY","STATE","CITY","LOCALITY"]);
  assert.equal(items[1].parentId,items[0].id);assert.equal(items[2].parentId,items[1].id);assert.equal(items[3].parentId,items[2].id);
  assert.equal(response.body.data.postalCode,"134003");
  await request(app).post("/resolve").send({countryCode:"US",state:"Haryana",city:"Ambala"}).expect(422);
  await request(app).post("/resolve").send({countryCode:"IN",state:"Maharashtra",city:"Ambala"}).expect(422);
  const centre=getDeliveryCityCentre(findDeliveryCities("Ambala","IN","Haryana")[0]!.id)!;
  const reverse=await request(app).get("/").query(centre).expect(200);
  assert.equal(reverse.body.data.items.length,1);
  const selected=await request(app).post("/select").send({selection:reverse.body.data.items[0].selection}).expect(200);
  assert.equal(selected.body.data.items.find((item:any)=>item.kind==="COUNTRY").code,"IN");
  assert.equal(selected.body.data.latitude,centre.latitude);assert.equal(selected.body.data.longitude,centre.longitude);
  // A reverse-geocoded building can be 400m away: keep the device pin even
  // when the provider supplies a different feature centre for the address.
  env.MAPBOX_GEOCODING_TOKEN="test-only-geocoder-token";
  const fetchMock=t.mock.method(globalThis,"fetch",async()=>new Response(JSON.stringify({features:[{
    properties:{name:"Nearby building",full_address:"Nearby building, Ambala",feature_type:"address",context:{country:{name:"India",country_code:"in"},place:{name:"Ambala"},region:{name:"Haryana"}}},
    geometry:{coordinates:[centre.longitude+0.004,centre.latitude+0.004]},
  }]}),{status:200,headers:{"Content-Type":"application/json"}}));
  const precise={latitude:centre.latitude+0.000123456,longitude:centre.longitude+0.000987654};
  const reverseProvider=await request(app).get("/").query(precise).expect(200);
  const exact=await request(app).post("/select").send({selection:reverseProvider.body.data.items[0].selection}).expect(200);
  assert.equal(exact.body.data.latitude,precise.latitude);assert.equal(exact.body.data.longitude,precise.longitude);
  fetchMock.mock.restore();
});
