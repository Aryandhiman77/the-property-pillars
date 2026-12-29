import assert from "node:assert/strict";
import {test} from "node:test";
import request from "supertest";
import {materialBrowseGroups, USER_ROLES} from "@the-property-pillar/contracts";
import {app} from "../src/app.js";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {sessionService} from "../src/services/session.service.js";
import {ensureCatalog} from "../src/profiles/masters.js";
import {catalogueRows} from "../src/profiles/catalogue.js";
import {contentModerationProvider} from "../src/workspace/moderation-provider.js";

test("material form catalogue coverage and personal shortlists across account roles", {skip:process.env.RUN_MATERIAL_CASCADE !== "1"}, async t => {
  t.mock.method(contentModerationProvider,"check",async()=>[]);
  assert.match(new URL(env.DATABASE_URL).pathname, /^\/tpp_test_/);
  const tenant = await prisma.tenant.create({data:{name:"Material catalogue fixture"}});
  await ensureCatalog(tenant.id);
  const categories = await catalogueRows(tenant.id, ["MATERIAL_CATEGORY"]);
  const children = await catalogueRows(tenant.id, ["MATERIAL_SUBCATEGORY"]);
  for (const group of materialBrowseGroups) {
    const parents = categories.filter(row => row.materialGroup === group.code);
    assert(parents.length, group.code);
    for (const parent of parents) assert(children.some(child => child.parentId === parent.id), parent.code);
  }
  const gravel = children.find(row => row.name === "Gravel")!;
  await prisma.masterItem.update({where:{id:gravel.id},data:{active:false}});
  await prisma.tenant.update({where:{id:tenant.id},data:{masterCatalogVersion:10}});
  await ensureCatalog(tenant.id);
  assert.equal(await prisma.masterItem.count({where:{parentId:gravel.parentId,name:"Gravel"}}),1);
  assert.equal((await prisma.masterItem.findUniqueOrThrow({where:{id:gravel.id}})).active,false);

  const property = await prisma.workspaceItem.create({data:{tenantId:tenant.id,collection:"PROPERTIES",title:"Published fixture",status:"PUBLISHED",publicAt:new Date(),data:{}}});
  const http = request(app), path="/api/v1/workspace/savedProperties";
  for (const role of USER_ROLES) {
    const user=await prisma.user.create({data:{tenantId:tenant.id,role,fullName:"Fixture "+role,passwordHash:"disabled"}});
    const session=await sessionService.issue({userId:user.id,role,tenantId:tenant.id,passwordHash:"disabled"});
    const cookie=env.SESSION_COOKIE_NAME+"="+session.token;
    if(role==="VENDOR"){
      const productPath="/api/v1/workspace/materialProducts";
      const draft=await http.post(productPath).set("Cookie",cookie).send({title:"Custom material fixture",status:"DRAFT",data:{category:"OTHER",materialGroup:"STEEL_METALS",categoryOther:"Bespoke steel",subcategoryOther:"Custom section"}});
      assert.equal(draft.status,201,JSON.stringify(draft.body));
      const itemPath=productPath+"/"+draft.body.data.id;
      const saved=(await prisma.workspaceItem.findUniqueOrThrow({where:{id:draft.body.data.id}})).data as Record<string,unknown>;
      assert.equal(saved.categoryOther,"Bespoke steel");
      assert.equal(saved.subcategoryOther,"Custom section");
      const sand=categories.find(row=>row.code==="SAND")!;
      const sandType=children.find(row=>row.parentId===sand.id)!;
      const changed=await http.patch(itemPath).set("Cookie",cookie).send({data:{category:"SAND",materialGroup:"CIVIL_CONCRETE",subcategoryId:sandType.id,categoryOther:null,subcategoryOther:null}});
      assert.equal(changed.status,200,JSON.stringify(changed.body));
      assert.equal(changed.body.data.data.subcategoryId,sandType.id);
      assert.equal(changed.body.data.data.categoryOther,undefined);
      assert.equal(changed.body.data.data.subcategoryOther,undefined);
    }
    assert.deepEqual((await http.get(path).set("Cookie",cookie).expect(200)).body.data,[]);
    const saved=await http.post(path).set("Cookie",cookie).send({title:property.title,data:{propertyId:property.id}}).expect(201);
    const id=saved.body.data.id;
    for(const status of ["ARCHIVED","ACTIVE"]){
      await http.patch(path+"/"+id).set("Cookie",cookie).send({status}).expect(200);
      assert.deepEqual((await http.get(path).set("Cookie",cookie).expect(200)).body.data,[{id,propertyId:property.id,status}]);
    }
  }
});
