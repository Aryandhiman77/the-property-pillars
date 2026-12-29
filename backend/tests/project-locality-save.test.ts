import assert from "node:assert/strict";
import {test} from "node:test";
import express from "express";
import request from "supertest";
import {prisma} from "../src/database/prisma.js";
import {projectsRouter} from "../src/projects/router.js";
import {ApiError} from "../src/utils/api-error.js";

test("typed project locality is saved and mirrored; unrelated edits retain existing locality IDs",async t=>{
  // Every database operation is stubbed: this checks the real route without writes.
  function stub(target:any,key:string,value:any){const old=target[key];target[key]=value;t.after(()=>{target[key]=old;});}
  const row={id:"locality-fixture",tenantId:"tenant-fixture",revision:4,name:"Fixture project",moderation:"DRAFT",countryId:"country",stateId:"state",cityId:"city",localityId:"legacy-locality",localityName:"Old locality",cityName:"City",workspace:{status:"DRAFT",ownerId:"builder-fixture"},builderProfile:{profile:{verification:"NOT_SUBMITTED"}}};
  const updates:any[]=[],mirrors:any[]=[];
  stub(prisma,"$transaction",(fn:any)=>fn(prisma));
  stub(prisma,"$queryRaw",async()=>[]);
  stub(prisma.builderProject,"findFirst",async()=>row);
  stub(prisma.builderProject,"findUniqueOrThrow",async()=>({_count:{phases:0,towers:0,units:0}}));
  stub(prisma.builderProject,"update",async(args:any)=>{updates.push(args.data);return {...row,...args.data};});
  stub(prisma.masterItem,"findFirst",async(args:any)=>({id:args.where.id,name:args.where.id==="city"?"City":"Master",kind:args.where.kind}));
  stub(prisma.workspaceItem,"findUniqueOrThrow",async()=>({data:{unchanged:"preserved"}}));
  stub(prisma.workspaceItem,"update",async(args:any)=>{mirrors.push(args.data);return {};});
  stub(prisma.workspaceEvent,"create",async()=>({}));
  stub(prisma.projectUnit,"findMany",async()=>[]);
  const app=express();app.use(express.json());
  app.use((req,_res,next)=>{req.session={sessionId:"fixture",tenantId:"tenant-fixture",userId:"builder-fixture",role:"BUILDER",name:"Fixture"};next();});
  app.use("/builder-projects",projectsRouter);
  app.use((error:ApiError,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{res.status(error.statusCode||500).json({error:{message:error.message}});});
  await request(app).patch("/builder-projects/locality-fixture").send({revision:4,fields:{localityName:"  New neighbourhood  ",localityId:null}}).expect(200);
  assert.equal(updates[0].localityName,"New neighbourhood");assert.equal(updates[0].localityId,null);
  assert.equal(mirrors[0].data.locality,"New neighbourhood");assert.equal(mirrors[0].data.unchanged,"preserved");
  updates.length=0;mirrors.length=0;
  await request(app).patch("/builder-projects/locality-fixture").send({revision:4,fields:{shortDescription:"Updated description"}}).expect(200);
  assert.equal(updates[0].localityName,"Old locality");assert(!Object.hasOwn(updates[0],"localityId"));
  assert.equal(mirrors[0].data.locality,"Old locality");
  updates.length=0;
  await request(app).patch("/builder-projects/locality-fixture").send({revision:4,fields:{localityName:"x".repeat(161)}}).expect(422);
  assert.equal(updates.length,0);
});
