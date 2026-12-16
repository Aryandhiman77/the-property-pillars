import assert from "node:assert/strict";
import {test} from "node:test";
import request from "supertest";
import {materialCategories, materialOptionValue, searchMaterialCategories} from "@the-property-pillar/contracts";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {prisma as db} from "../src/database/prisma.js";
import {sessionService} from "../src/services/session.service.js";
import {ensureCatalog, masterSeed} from "../src/profiles/masters.js";
import {contentModerationProvider} from "../src/workspace/moderation-provider.js";

test("material categories cover structural and finishing supplies and resolve common search terms", () => {
  assert(materialCategories.length >= 50);
  assert.equal(new Set(materialCategories.map(entry => entry.value)).size, materialCategories.length);
  for (const [query, code] of [["RMC", "READY_MIX_CONCRETE"], ["mineral wool", "INSULATION"], ["MDF", "PLYWOOD_BOARDS"], ["geogrids", "GEOTEXTILES"], ["TMT bars", "TMT_STEEL"]]) {
    assert(searchMaterialCategories(query!).some(entry => entry.value === code));
    assert.equal(materialOptionValue(materialCategories, query), code);
  }
  assert.equal(materialOptionValue(materialCategories, "Cement & Concrete"), "CEMENT");
  assert.equal(materialOptionValue(materialCategories, "Tiles & Flooring"), "TILES");
});

test("existing catalogues gain the new categories without replacing old masters; aliases search and selected codes save", {
  skip: process.env.RUN_MATERIAL_CATEGORY_CHECK !== "1",
}, async t => {
  assert(["127.0.0.1", "localhost"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant = await db.tenant.create({data: {name: "Temporary material category upgrade check", masterCatalogVersion: 6}});
  const previousTenant=env.PUBLIC_TENANT_ID;env.PUBLIC_TENANT_ID=tenant.id;
  t.mock.method(contentModerationProvider, "check", async () => []);
  try {
    const cement = masterSeed(tenant.id, "MATERIAL_CATEGORY", "CEMENT", "Existing cement label");
    const custom = masterSeed(tenant.id, "MATERIAL_CATEGORY", "RECLAIMED_SPECIAL", "Custom reclaimed materials");
    await db.masterItem.createMany({data: [{...cement, active: false}, custom]});
    await Promise.all([ensureCatalog(tenant.id), ensureCatalog(tenant.id)]);
    assert.equal((await db.tenant.findUniqueOrThrow({where: {id: tenant.id}})).masterCatalogVersion, 7);
    const old = await db.masterItem.findUniqueOrThrow({where: {id: cement.id}});
    assert.equal(old.active, false); assert.equal(old.name, "Existing cement label");
    assert.equal((await db.masterItem.findUniqueOrThrow({where: {id: custom.id}})).name, custom.name);
    const vendor = await db.user.create({data: {tenantId: tenant.id, role: "VENDOR", fullName: "Material category fixture", passwordHash: "test-only"}});
    const session = await sessionService.issue({tenantId: tenant.id, userId: vendor.id, role: "VENDOR", passwordHash: "test-only"});
    const cookie = env.SESSION_COOKIE_NAME + "=" + session.token;
    const masters = "/api/v1/profiles/masters?kind=MATERIAL_CATEGORY";
    await request(app).get(masters).expect(401);
    const search = await request(app).get(masters + "&q=mineral%20wool").set("Cookie", cookie).expect(200);
    assert(search.body.data.items.some((entry: {code: string}) => entry.code === "INSULATION"));
    const rmc = await request(app).get(masters + "&q=RMC").set("Cookie", cookie).expect(200);
    assert(rmc.body.data.items.some((entry: {code: string}) => entry.code === "READY_MIX_CONCRETE"));
    const first = (await request(app).get(masters).set("Cookie", cookie).expect(200)).body.data;
    assert.equal(first.items.length, 50); assert(first.next);
    const second = (await request(app).get(masters + "&cursor=" + first.next).set("Cookie", cookie).expect(200)).body.data;
    assert(second.items.length > 0);
    assert(!second.items.some((entry: {id: string}) => first.items.some((prior: {id: string}) => prior.id === entry.id)));
    const created = (await request(app).post("/api/v1/workspace/materialProducts").set("Cookie", cookie).send({
      title: "Mineral wool insulation roll", status: "DRAFT", data: {category: "INSULATION", unit: "ROLL"},
    }).expect(201)).body.data;
    const product = await db.materialProduct.findUniqueOrThrow({where: {id: created.id}});
    assert.equal(product.categoryId, masterSeed(tenant.id, "MATERIAL_CATEGORY", "INSULATION", "").id);
    const admin=await db.user.create({data:{tenantId:tenant.id,role:"ADMIN",fullName:"Category admin fixture",passwordHash:"test-only"}});
    const adminSession=await sessionService.issue({tenantId:tenant.id,userId:admin.id,role:"ADMIN",passwordHash:"test-only"});
    const adminCookie=env.SESSION_COOKIE_NAME+"="+adminSession.token,importUrl="/api/v1/material-catalog/categories/import";
    const csv='name,code,sortOrder,active\n"Recycled timber, beams",RECLAIMED_BEAMS,7,true\nInsulation and soundproofing,INSULATION,8,false\n';
    await request(app).post(importUrl).send({csv,mode:"preview"}).expect(401);
    await request(app).post(importUrl).set("Cookie",cookie).send({csv,mode:"apply"}).expect(403);
    const count=await db.masterItem.count({where:{tenantId:tenant.id,kind:"MATERIAL_CATEGORY"}});
    const preview=(await request(app).post(importUrl).set("Cookie",adminCookie).send({csv,mode:"preview"}).expect(200)).body.data;
    assert.equal(preview.created,1);assert.equal(preview.updated,1);assert.equal(preview.applied,false);
    assert.equal(await db.masterItem.count({where:{tenantId:tenant.id,kind:"MATERIAL_CATEGORY"}}),count);
    const bad='name,code,active\nValid entry,NOT_PARTIALLY_IMPORTED,true\nInvalid entry,INVALID,perhaps\n';
    await request(app).post(importUrl).set("Cookie",adminCookie).send({csv:bad,mode:"apply"}).expect(422);
    assert.equal(await db.masterItem.count({where:{tenantId:tenant.id,code:"NOT_PARTIALLY_IMPORTED"}}),0);
    const applied=(await request(app).post(importUrl).set("Cookie",adminCookie).send({csv,mode:"apply"}).expect(200)).body.data;
    assert.equal(applied.applied,true);
    let publicChoices=(await request(app).get('/api/v1/material-catalog/options?kind=MATERIAL_CATEGORY&q=Recycled').expect(200)).body.data.items;
    assert(publicChoices.some((row:{name:string})=>row.name==='Recycled timber, beams'));
    assert.equal((await request(app).get('/api/v1/material-catalog/selection?category=INSULATION').expect(200)).body.data.category,null);
    const imported=await db.masterItem.findFirstOrThrow({where:{tenantId:tenant.id,kind:"MATERIAL_CATEGORY",code:"RECLAIMED_BEAMS"}});
    await request(app).patch('/api/v1/profiles/masters/'+imported.id).set("Cookie",adminCookie).send({name:"Renamed timber beams"}).expect(200);
    assert.equal((await request(app).get('/api/v1/material-catalog/selection?category=RECLAIMED_BEAMS').expect(200)).body.data.category.name,"Renamed timber beams");
    await request(app).patch('/api/v1/profiles/masters/'+imported.id).set("Cookie",adminCookie).send({active:false}).expect(200);
    publicChoices=(await request(app).get('/api/v1/material-catalog/options?kind=MATERIAL_CATEGORY&q=Renamed').expect(200)).body.data.items;
    assert.equal(publicChoices.length,0);
    await request(app).get('/api/v1/material-catalog/options?kind=COUNTRY').expect(422);
  } finally {
    env.PUBLIC_TENANT_ID=previousTenant;
    await db.workspaceEvent.deleteMany({where: {tenantId: tenant.id}});
    await db.materialProduct.deleteMany({where: {tenantId: tenant.id}});
    await db.workspaceItem.deleteMany({where: {tenantId: tenant.id}});
    await db.domainProfile.deleteMany({where: {user: {tenantId: tenant.id}}});
    await db.productSpecificationDefinition.deleteMany({where: {tenantId: tenant.id}});
    await db.masterItem.updateMany({where: {tenantId: tenant.id}, data: {parentId: null}});
    await db.masterItem.deleteMany({where: {tenantId: tenant.id}});
    await db.tenant.delete({where: {id: tenant.id}});
  }
});
