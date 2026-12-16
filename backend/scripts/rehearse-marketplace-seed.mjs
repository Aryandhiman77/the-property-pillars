/** Full migration/import/idempotency test against a temporary, isolated PostgreSQL database. */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {gunzipSync} from "node:zlib";
import {spawnSync} from "node:child_process";
import {PrismaClient} from "@prisma/client";
import {env} from "../src/config/env.ts";
import {prisma} from "../src/database/prisma.ts";
import {seedMarketplace} from "./seed-marketplace.mjs";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";

const apiRoot=fileURLToPath(new URL("../",import.meta.url));
const require=createRequire(import.meta.url);
if(process.env.SEED_REHEARSAL_CHILD==="1"){
  try{
    assert.match(new URL(env.DATABASE_URL).pathname,/^\/tpp_seed_rehearsal_\d+$/);
    const catalogue=process.env.CATALOGUE_REHEARSAL==="1";
    const bundle=JSON.parse(gunzipSync(await readFile(new URL(catalogue?"../data/current-catalogue.json.gz":"../data/marketplace-seed.json.gz",import.meta.url))).toString("utf8"));
    const first=await seedMarketplace(bundle,{apply:true});
    assert.equal(first.errors.length,0,JSON.stringify(first.errors));
    assert.equal(first.businesses.errors.length,0);
    const userCount=await prisma.user.count(),itemCount=await prisma.workspaceItem.count();
    assert.equal(userCount,first.createdProfiles.length+first.businesses.createdProfiles.length);
    assert.equal(itemCount,first.createdListings.length+first.businesses.createdDirectoryProfiles.length+first.businesses.createdMaterials.length);
    assert.ok(userCount>100&&itemCount>200);
    assert.equal(await prisma.user.count({where:{phone:null,email:null}}),0);
    assert.equal(await prisma.user.count({where:{ownedItems:{none:{}}}}),0);
    assert.equal(await prisma.materialProduct.count({where:{vendorProfileId:null}}),0);
    for(const registration of bundle.registrations)for(const source of registration.projects??[]){
      const imported=await prisma.builderProject.findUnique({where:{id:source.id},include:{media:true}});
      if(!imported){assert(first.skipped.some(row=>row.id===registration.user.id));continue;}
      assert.equal(imported.name,source.name);assert.equal(imported.aboutHtml,source.aboutHtml);assert.equal(imported.revision,source.revision);assert.equal(imported.media.length,source.media.length);
    }
    if(!catalogue)assert.equal(await prisma.workspaceItem.count({where:{data:{path:["city"],string_contains:"New York"}}}),0);
    const item=await prisma.workspaceItem.findFirstOrThrow({where:{collection:"PROPERTIES"}});
    await prisma.workspaceItem.update({where:{id:item.id},data:{title:"Edited on VPS",status:"PAUSED"}});
    const featured=await prisma.user.findFirstOrThrow({where:{featuredAt:{not:null}}});
    await prisma.user.update({where:{id:featured.id},data:{featuredAt:null}});
    const second=await seedMarketplace(bundle,{apply:true});
    assert.equal(second.errors.length,0,JSON.stringify(second.errors));
    assert.equal(second.createdProfiles.length+second.createdListings.length,0);
    assert.equal(second.businesses.createdProfiles.length+second.businesses.createdMaterials.length+second.businesses.createdServices.length,0);
    assert.equal(await prisma.user.count(),userCount);
    assert.equal(await prisma.workspaceItem.count(),itemCount);
    assert.equal((await prisma.workspaceItem.findUniqueOrThrow({where:{id:item.id}})).title,"Edited on VPS");
    assert.equal((await prisma.workspaceItem.findUniqueOrThrow({where:{id:item.id}})).status,"PAUSED");
    assert.equal((await prisma.user.findUniqueOrThrow({where:{id:featured.id}})).featuredAt,null);
    const source=bundle.registrations[0];
    const collision={...source,user:{...source.user,id:"seed-conflict-test"}};
    const conflicting=await seedMarketplace({...bundle,registrations:[collision],businesses:{registrations:[]}},{apply:true});
    assert.equal(conflicting.skipped.length,1);
    assert.equal(await prisma.user.count({where:{id:"seed-conflict-test"}}),0);
    console.log(JSON.stringify({passed:true,users:userCount,items:itemCount,materials:await prisma.materialProduct.count(),services:await prisma.professionalService.count(),
      cities:await prisma.masterItem.count({where:{kind:"CITY"}}),repeatCreated:0,preservedEdits:true,excludedNewYork:!catalogue,contactConflictSkipped:true,skippedProfiles:first.skipped,skippedBusinesses:first.businesses.skipped.length}));
  }finally{await prisma.$disconnect();}
}else{
  const name="tpp_seed_rehearsal_"+Date.now();
  const adminUrl=new URL(env.DATABASE_URL),target=new URL(env.DATABASE_URL);
  adminUrl.pathname="/postgres";target.pathname="/"+name;
  if(!["localhost","127.0.0.1"].includes(target.hostname))throw Error("Rehearsal is restricted to local PostgreSQL.");
  const admin=new PrismaClient({datasourceUrl:adminUrl.href});
  let created=false;
  try{
    await admin.$executeRawUnsafe('CREATE DATABASE "'+name+'"');created=true;
    const childEnv={...process.env,DATABASE_URL:target.href,PUBLIC_TENANT_ID:"seed-rehearsal-"+Date.now(),SEED_REHEARSAL_CHILD:"1"};
    for(const args of [[require.resolve("prisma/build/index.js"),"migrate","deploy"],["--import","tsx","scripts/rehearse-marketplace-seed.mjs"]]){
      const result=spawnSync(process.execPath,args,{cwd:apiRoot,env:childEnv,stdio:"inherit"});
      if(result.status!==0)throw Error("Rehearsal failed at "+args.join(" "));
    }
  }finally{
    if(created&&/^tpp_seed_rehearsal_\d+$/.test(name))await admin.$executeRawUnsafe('DROP DATABASE "'+name+'" WITH (FORCE)');
    await admin.$disconnect();await prisma.$disconnect();
  }
}

