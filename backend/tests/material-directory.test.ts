import {test} from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {prisma as db} from "../src/database/prisma.js";
import {materialSearchQuery,materialFacetRequest} from "../src/workspace/material-directory.js";

test("material filters accept bounded multi-selects and reject malformed specifications and invalid ranges",()=>{
  const parsed=materialSearchQuery.parse({mBrand:["UltraTech","ACC"],mCategory:"CEMENT",mSpec:JSON.stringify({id:"grade",value:"53"}),minPrice:"300",maxPrice:"400",currency:"INR",mUnit:"BAG"});
  assert.deepEqual(parsed.mBrand,["UltraTech","ACC"]);assert.deepEqual(parsed.mCategory,["CEMENT"]);assert.deepEqual(parsed.mSpec,[{id:"grade",value:"53"}]);
  for(const input of [{mSpec:'{"id":"grade"}'},{mSpec:"not-json"},{minPrice:100,maxPrice:50,currency:"INR"},{minPrice:100},{sort:"price-low"},{mBrand:Array(61).fill("brand")},{minOrder:10,maxOrder:2},{mAvailability:"FAKE"}])assert(!materialSearchQuery.safeParse(input).success);
  assert(!materialFacetRequest.safeParse({field:'b.id); DROP TABLE "User";--'}).success);
});

test("material search and facets share real listing filters, counts, pagination and public visibility",{skip:process.env.RUN_MATERIAL_FILTER_CHECK!=="1"},async()=>{
  assert(["localhost","127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant=await db.tenant.create({data:{name:"Temporary material filter verification"}}),oldTenant=env.PUBLIC_TENANT_ID;
  env.PUBLIC_TENANT_ID=tenant.id;
  const prefix="/api/v1/public/materials",ids:Record<string,string>={};
  const get=async(path:string,query:Record<string,unknown>={})=>{const res=await request(app).get(prefix+path).query(query).expect(200);return res.body.data;};
  try{
    const a=await db.user.create({data:{tenantId:tenant.id,role:"VENDOR",fullName:"Filter supplier A",email:"filter-a@example.invalid"}});
    const b=await db.user.create({data:{tenantId:tenant.id,role:"VENDOR",fullName:"Filter supplier B"}});
    const inactive=await db.user.create({data:{tenantId:tenant.id,role:"VENDOR",fullName:"Inactive vendor",status:"SUSPENDED"}});
    const profile=await db.domainProfile.create({data:{userId:a.id,role:"VENDOR",verification:"VERIFIED",vendorProfile:{create:{businessName:"Builder Supply",delivery:true}}}});
    await db.domainProfile.create({data:{userId:b.id,role:"VENDOR",vendorProfile:{create:{businessName:"City Supply"}}}});
    const masters=await Promise.all([...["CEMENT","TILES","PAINTS","BULK"].map(code=>db.masterItem.create({data:{tenantId:tenant.id,kind:"MATERIAL_CATEGORY",code,name:code==="CEMENT"?"Structural cement":code}})),
      ...["BAG","SQFT","L"].map(code=>db.masterItem.create({data:{tenantId:tenant.id,kind:"MATERIAL_UNIT",code,name:code==="BAG"?"Bag":code}}))]);
    const grade=await db.productSpecificationDefinition.create({data:{tenantId:tenant.id,categoryId:masters[0]!.id,name:"Grade",fieldType:"TEXT"}});
    const finish=await db.productSpecificationDefinition.create({data:{tenantId:tenant.id,categoryId:masters[1]!.id,name:"Finish",fieldType:"MULTI_SELECT"}});
    const weight=await db.productSpecificationDefinition.create({data:{tenantId:tenant.id,categoryId:masters[0]!.id,name:"Bag weight",fieldType:"UNIT_VALUE",unit:"kg"}});
    const create=async(key:string,data:Record<string,unknown>,status="PUBLISHED",owner=a.id,publicAt:Date|null=new Date())=>{
      const row=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:owner,collection:"MATERIAL_PRODUCTS",title:key,description:"Construction material",status,publicAt,data:data as never}});ids[key]=row.id;
      await db.materialProduct.create({data:{id:row.id,tenantId:tenant.id,vendorProfileId:owner===a.id?profile.id:undefined,
        categoryId:masters.find(m=>m.kind==="MATERIAL_CATEGORY"&&m.code===data.category)?.id,unitId:masters.find(m=>m.kind==="MATERIAL_UNIT"&&m.code===data.unit)?.id}});
      return row;
    };
    const common={category:"CEMENT",unit:"BAG",currency:"INR",pricingType:"FIXED",indicativePrice:350,brand:"UltraTech",availabilityStatus:"IN_STOCK",minimumOrderQuantity:10,photoEnquiryPhone:"+919999999999"};
    await create("Cement A",{...common,deliveryAvailable:true,priceIncludesTax:true,city:"Ambala",mediaUrls:["https://example.invalid/product.webp"],specifications:{[grade.id]:"53",[weight.id]:10}});
    await create("Cement B",{...common,brand:"ACC",pricingType:"RANGE",indicativePrice:300,maxPrice:400,minimumOrderQuantity:5,availabilityStatus:"LIMITED_STOCK",deliveryAvailable:false,priceIncludesTax:false,deliveryCities:["Chandigarh"],specifications:{[grade.id]:"43"}},"PUBLISHED",b.id);
    await create("Tiles",{...common,category:"TILES",brand:"Kajaria",unit:"SQFT",indicativePrice:50,minimumOrderQuantity:100,mediaUrls:["https://example.invalid/tiles.webp"],specifications:{[finish.id]:["Matt","Outdoor"]}},"OUT_OF_STOCK");
    await create("Paint",{...common,category:"PAINTS",brand:"Asian Paints",unit:"L",pricingType:"STARTING_FROM",indicativePrice:500,minimumOrderQuantity:1});
    await create("Ask price",{...common,pricingType:"ON_REQUEST",indicativePrice:999,specifications:{[grade.id]:"53"}});
    await create("USD cement",{...common,brand:"Imported",currency:"USD",indicativePrice:5});
    for(let i=0;i<24;i++)await create("Bulk "+i,{...common,category:"BULK",brand:"Bulk "+String(i).padStart(2,"0"),minimumOrderQuantity:1});
    await create("Hidden draft",common,"DRAFT");await create("Hidden paused",common,"PAUSED");await create("Hidden private",common,"PUBLISHED",a.id,null);await create("Hidden inactive",common,"PUBLISHED",inactive.id);
    const search=await get("/search");assert.equal(search.total,30);assert.equal(search.items.length,20);assert(!JSON.stringify(search).includes("photoEnquiryPhone"));assert(!JSON.stringify(search).includes("filter-a@example.invalid"));
    const filtered=await get("/search",{mCategory:"CEMENT",mBrand:"ultratech"});assert.equal(filtered.total,2);
    assert(filtered.items.every((item:{data:{categoryLabel:string}})=>item.data.categoryLabel==="Structural cement"));
    assert.equal((await get("/search",{mCategory:["CEMENT","TILES"],mBrand:["UltraTech","Kajaria"]})).total,3);
    assert.equal((await get("/search",{mAvailability:"OUT_OF_STOCK"})).items[0].title,"Tiles");
    assert.equal((await get("/search",{mSpec:JSON.stringify({id:grade.id,value:"53"})})).total,2);
    assert.equal((await get("/search",{mSpec:[JSON.stringify({id:finish.id,value:"Matt"}),JSON.stringify({id:finish.id,value:"Outdoor"})]})).total,1);
    assert.equal((await get("/search",{mCity:"Chandigarh"})).items[0].title,"Cement B");
    assert.equal((await get("/search",{place:JSON.stringify({kind:"city",value:"Chandigarh",country:"IN"})})).items[0].title,"Cement B");
    assert.equal((await get("/search",{minPrice:350,maxPrice:350,currency:"INR",mCategory:"CEMENT",mUnit:"BAG"})).total,2);
    assert.equal((await get("/search",{minPrice:600,currency:"INR",mCategory:"PAINTS",mUnit:"L"})).total,1);
    assert.equal((await get("/search",{mPricing:"ON_REQUEST",minPrice:1,currency:"INR",mUnit:"BAG"})).total,0);
    assert.equal((await get("/search",{minOrder:50})).items[0].title,"Tiles");
    assert.equal((await get("/search",{mQuantity:"10"})).total,3);assert.equal((await get("/search",{mQuantity:["5","10"]})).total,4);
    assert.equal((await get("/search",{mDelivery:"0"})).total,1);assert.equal((await get("/search",{mTax:"1"})).total,1);
    assert.equal((await get("/search",{hasPhotos:"1"})).total,2);assert.equal((await get("/search",{mSupplier:b.id})).total,1);
    assert.equal((await get("/search",{verifiedSeller:"1",mBrand:"ACC"})).total,0);
    const facets=await get("/filter-facets",{mCategory:"CEMENT",mBrand:"UltraTech"});
    assert.equal(facets.stats.total,2);assert.equal(facets.groups.find((g:{key:string})=>g.key==="mBrand").items.find((o:{value:string})=>o.value==="ACC").count,1);
    assert(facets.groups.some((g:{key:string})=>g.key==="spec:"+grade.id));assert(!facets.groups.some((g:{key:string})=>g.key==="spec:"+finish.id));
    assert(!facets.groups.some((g:{key:string})=>["mTax","mDelivery","mQuantity"].includes(g.key)));assert.equal(facets.stats.deliveryAvailable,2);
    const allCategories=await get("/filter-facets");assert(!allCategories.groups.some((g:{key:string})=>g.key.startsWith("spec:")));
    const tilesFacets=await get("/filter-facets",{mCategory:"TILES"});
    assert(tilesFacets.groups.some((g:{key:string})=>g.key==="spec:"+finish.id));assert(!tilesFacets.groups.some((g:{key:string})=>["spec:"+grade.id,"spec:"+weight.id].includes(g.key)));
    assert.deepEqual(tilesFacets.groups.find((g:{key:string})=>g.key==="mBrand").items.map((o:{value:string})=>o.value),["Kajaria"]);
    assert.deepEqual(tilesFacets.groups.find((g:{key:string})=>g.key==="mUnit").items.map((o:{value:string})=>o.value),["SQFT"]);
    const staleSpec=await get("/filter-facets",{mCategory:"TILES",mSpec:JSON.stringify({id:grade.id,value:"53"})});assert(!staleSpec.groups.some((g:{key:string})=>g.key==="spec:"+grade.id));
    const combined=await get("/filter-facets",{mCategory:["CEMENT","TILES"]});for(const id of [grade.id,weight.id,finish.id])assert(combined.groups.some((g:{key:string})=>g.key==="spec:"+id));
    const categoryOptions=await get("/facet-options",{field:"mCategory",mCategory:"CEMENT",mBrand:"UltraTech",mSpec:JSON.stringify({id:grade.id,value:"53"})});assert(categoryOptions.items.some((o:{value:string})=>o.value==="TILES"));
    const quantities=await get("/facet-options",{field:"mQuantity",mCategory:"CEMENT"});assert.equal(quantities.items.find((o:{value:string})=>o.value==="10").count,3);
    const weights=await get("/facet-options",{field:"spec:"+weight.id});assert.equal(weights.items[0].label,"10 kg");assert.equal(weights.items[0].value,"10");
    assert.equal((await get("/search",{mSpec:JSON.stringify({id:weight.id,value:"10"})})).items[0].title,"Cement A");
    await db.productSpecificationDefinition.update({where:{id:weight.id},data:{unit:"g"}});assert.equal((await get("/facet-options",{field:"spec:"+weight.id})).items[0].label,"10 g");
    const options=await get("/facet-options",{field:"mBrand",mCategory:"BULK"});assert.equal(options.items.length,20);assert.equal(options.next,20);
    assert.equal((await get("/facet-options",{field:"mBrand",mCategory:"BULK",cursor:20})).items.length,4);
    const last=await get("/facet-options",{field:"mBrand",mCategory:"BULK",search:"Bulk 23"});assert.equal(last.items[0].label,"Bulk 23");assert.equal(last.items[0].count,1);
    const page2=await get("/search",{page:2});assert.equal(page2.items.length,10);assert(!page2.items.some((item:{id:string})=>search.items.some((first:{id:string})=>first.id===item.id)));
    const ordered=await get("/search",{sort:"price-low",currency:"INR",mCategory:"CEMENT",mUnit:"BAG"});assert.equal(ordered.items[0].title,"Cement B");
    const now=new Date(),order=await db.billingOrder.create({data:{tenantId:tenant.id,userId:a.id,status:"CAPTURED",priceId:"local-test",planName:"Test feature",entitlementType:"LISTING_FEATURE",entitlementDays:1,targetId:ids["Cement A"],idempotencyKey:"material-filter-test",requestHash:"test",receipt:"material-filter-"+tenant.id,basePaise:100,taxRateBps:0,taxPaise:0,totalPaise:100,billingSnapshot:{},supplierSnapshot:{},termsAcceptedAt:now}});
    const entitlement=await db.billingEntitlement.create({data:{tenantId:tenant.id,userId:a.id,type:"LISTING_FEATURE",targetId:ids["Cement A"],sourceOrderId:order.id,startsAt:new Date(now.getTime()-1000),endsAt:new Date(now.getTime()+60000)}});
    const featured=await get("/search",{featured:"1"});assert.equal(featured.items[0]?.title,"Cement A",JSON.stringify(featured));
    await db.billingEntitlement.update({where:{id:entitlement.id},data:{endsAt:new Date(now.getTime()-1)}});assert.equal((await get("/search",{featured:"1"})).total,0);
    await request(app).get(prefix+"/search").query({minPrice:20,maxPrice:10,currency:"INR"}).expect(422);
    await request(app).get(prefix+"/facet-options").query({field:"privatePhone"}).expect(422);
    const other=await db.tenant.create({data:{name:"Temporary other material tenant"}});
    try{const user=await db.user.create({data:{tenantId:other.id,role:"VENDOR",fullName:"Other tenant vendor"}});await db.workspaceItem.create({data:{tenantId:other.id,ownerId:user.id,collection:"MATERIAL_PRODUCTS",title:"Other tenant secret",status:"PUBLISHED",publicAt:new Date(),data:common}});assert.equal((await get("/search",{q:"Other tenant secret"})).total,0);}finally{await db.tenant.delete({where:{id:other.id}});}
  }finally{
    env.PUBLIC_TENANT_ID=oldTenant;
    await db.billingEntitlement.deleteMany({where:{tenantId:tenant.id}});await db.billingOrder.deleteMany({where:{tenantId:tenant.id}});
    await db.workspaceItem.deleteMany({where:{tenantId:tenant.id}});await db.productSpecificationDefinition.deleteMany({where:{tenantId:tenant.id}});
    await db.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});await db.masterItem.deleteMany({where:{tenantId:tenant.id}});await db.tenant.delete({where:{id:tenant.id}});
  }
});
