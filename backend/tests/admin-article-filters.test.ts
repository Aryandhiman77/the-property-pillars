import assert from "node:assert/strict";
import {test} from "node:test";
import express from "express";
import request from "supertest";
import {prisma} from "../src/database/prisma.js";
import {articlesRouter} from "../src/articles/router.js";
test("admin article filters retain tenant scope and pagination",async t=>{
 const scopes:any[]=[];const old={transaction:prisma.$transaction,find:prisma.article.findMany,count:prisma.article.count};
 t.after(()=>{prisma.$transaction=old.transaction;prisma.article.findMany=old.find;prisma.article.count=old.count;});
 (prisma as any).$transaction=(ops:any[])=>Promise.all(ops);(prisma.article as any).findMany=async(args:any)=>{scopes.push(args);return [];};(prisma.article as any).count=async(args:any)=>{scopes.push(args);return 0;};
 const app=express();app.use((req,_res,next)=>{req.session={sessionId:"fixture",tenantId:"tenant-a",userId:"admin-a",role:req.get("x-role")||"ADMIN",name:"Admin"} as any;next();});app.use(articlesRouter);app.use((error:any,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{res.status(error.statusCode||500).json({error:{message:error.message}});});
 await request(app).get("/workspace/articles?q=Homes&status=DRAFT&page=2&limit=12").expect(200);assert.equal(scopes[0].skip,12);assert.equal(scopes[0].take,12);assert.deepEqual(scopes[0].where,{tenantId:"tenant-a",title:{contains:"Homes",mode:"insensitive"},status:"DRAFT"});assert.deepEqual(scopes[1].where,scopes[0].where);
 await request(app).get("/workspace/articles?status=INVALID").expect(422);await request(app).get("/workspace/articles").set("x-role","BUILDER").expect(403);
});
