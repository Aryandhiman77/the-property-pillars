import assert from "node:assert/strict";
import {test} from "node:test";
import {randomInt,randomUUID} from "node:crypto";
import request from "supertest";
import type {UserRole} from "@prisma/client";
import {app} from "../src/app.js";
import {prisma as db} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {sessionService} from "../src/services/session.service.js";
import {advertiserRatings} from "../src/workspace/advertiser-ratings.js";
import {reviewRoleAllowed} from "../src/workspace/advertiser-reviews.js";
import {mobileViewedEmail} from "../src/workspace/property-enquiry-email.js";

test("review role rules and contact-view email callbacks",()=>{
  assert.equal(reviewRoleAllowed({id:"a",role:"DEALER"},{id:"b",role:"DEALER"}),false);
  assert.equal(reviewRoleAllowed({id:"a",role:"BUYER"},{id:"a",role:"BUILDER"}),false);
  assert.equal(reviewRoleAllowed({id:"a",role:"BUYER"},{id:"b",role:"DEALER"}),true);
  for(const role of ["DEALER","BUILDER","PROFESSIONAL","BLUE_COLLAR_WORKER","VENDOR"]){
    assert.equal(reviewRoleAllowed({id:"a",role},{id:"b",role}),false);
    assert.equal(reviewRoleAllowed({id:"a",role:"BUYER"},{id:"b",role}),true);
  }
  const mail=mobileViewedEmail("Buyer <script>","+919876540123","Home & office","https://example.test/en/dashboard?view=propertyInquiries&lead=1");
  assert.ok(mail.subject.includes("viewed your mobile number."));assert.ok(mail.html.includes('href="tel:+919876540123"'));assert.ok(mail.html.includes("Contact that user"));assert.ok(mail.html.includes("&lt;script&gt;"));assert.equal(mail.html.includes("<script>"),false);
});

test("completed-inquiry reviews, private notes and cross-role contact-reveal leads are enforced",{skip:process.env.RUN_REVIEW_CONTACT_CHECK!=="1"},async()=>{
  assert.ok(["127.0.0.1","localhost"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant=await db.tenant.create({data:{name:"Temporary review and contact validation"}}),otherTenant=await db.tenant.create({data:{name:"Temporary review isolation"}});
  const previousTenant=env.PUBLIC_TENANT_ID;env.PUBLIC_TENANT_ID=tenant.id;
  try{
    async function user(role:UserRole,tenantId=tenant.id){const u=await db.user.create({data:{tenantId,role,fullName:"Test "+role,phone:"+9198"+randomInt(10000000,99999999),phoneVerifiedAt:new Date(),email:randomUUID()+"@example.invalid",passwordHash:"test-only"}});const s=await sessionService.issue({tenantId,userId:u.id,role,passwordHash:"test-only"});return {...u,cookie:env.SESSION_COOKIE_NAME+"="+s.token};}
    const buyer=await user("BUYER"),stranger=await user("BUYER"),dealer=await user("DEALER"),peer=await user("DEALER"),builder=await user("BUILDER"),outsider=await user("BUYER",otherTenant.id);
    const listing=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:builder.id,collection:"PROPERTIES",status:"PUBLISHED",publicAt:new Date(),title:"Review test property",data:{shareContactWithEnquirers:true,contactPhone:builder.phone,city:"Chandigarh"}}});
    const lead=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:buyer.id,targetUserId:builder.id,parentId:listing.id,collection:"PROPERTY_INQUIRIES",status:"NEW",title:listing.title,data:{propertyId:listing.id,fullName:buyer.fullName,phone:buyer.phone}}});
    const endpoint="/api/v1/public/listing-profiles/"+builder.id+"/reviews";
    const review={inquiryId:lead.id,stars:5,title:"Smooth completed transaction",body:"Helpful guidance and a smooth completed transaction."};
    await request(app).post(endpoint).send(review).expect(401);
    await request(app).post(endpoint).set("Cookie",buyer.cookie).send(review).expect(403);
    await request(app).patch("/api/v1/workspace/propertyInquiries/"+lead.id).set("Cookie",buyer.cookie).send({status:"SOLD"}).expect(409);
    await request(app).patch("/api/v1/workspace/propertyInquiries/"+lead.id).set("Cookie",builder.cookie).send({status:"SOLD"}).expect(200);
    for(const stars of [0,6,2.5])await request(app).post(endpoint).set("Cookie",buyer.cookie).send({...review,stars}).expect(422);
    await request(app).post(endpoint).set("Cookie",buyer.cookie).send({...review,title:"ab"}).expect(422);
    await request(app).post(endpoint).set("Cookie",stranger.cookie).send(review).expect(403);
    await request(app).post(endpoint).set("Cookie",outsider.cookie).send(review).expect(404);
    const saved=await request(app).post(endpoint).set("Cookie",buyer.cookie).send(review).expect(201);
    const updated=await request(app).post(endpoint).set("Cookie",buyer.cookie).send({...review,stars:4}).expect(201);assert.equal(saved.body.data.id,updated.body.data.id);
    assert.deepEqual((await advertiserRatings(tenant.id,[builder.id])).get(builder.id),{rating:4,reviewCount:1});
    const publicReviews=await request(app).get(endpoint).expect(200);
    assert.equal(publicReviews.body.data.rating,4);assert.equal(publicReviews.body.data.reviewCount,1);
    assert.equal(publicReviews.body.data.items[0].body,review.body);assert.equal(publicReviews.body.data.mine,null);
    assert.equal(publicReviews.body.data.items[0].title,review.title);assert.equal(publicReviews.body.data.distribution[4],1);assert.equal(publicReviews.body.data.distribution[5],0);
    assert.equal(publicReviews.body.data.eligibility.allowed,false);
    const eligibility=await request(app).get(endpoint).set("Cookie",buyer.cookie).expect(200);assert.equal(eligibility.body.data.eligibility.allowed,true);assert.equal(eligibility.body.data.mine.stars,4);
    const peerLead=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:dealer.id,targetUserId:peer.id,collection:"PROPERTY_INQUIRIES",status:"RENTED",title:"Dealer transaction",data:{}}});
    await request(app).post("/api/v1/public/listing-profiles/"+peer.id+"/reviews").set("Cookie",dealer.cookie).send({...review,inquiryId:peerLead.id}).expect(403);
    await request(app).post(endpoint).set("Cookie",builder.cookie).send(review).expect(403);
    const rentalLead=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:buyer.id,targetUserId:dealer.id,collection:"PROPERTY_INQUIRIES",status:"RENTED",title:"Completed rental",data:{}}});
    await request(app).post("/api/v1/public/listing-profiles/"+dealer.id+"/reviews").set("Cookie",buyer.cookie).send({...review,inquiryId:rentalLead.id}).expect(201);
    assert.deepEqual((await advertiserRatings(tenant.id,[dealer.id])).get(dealer.id),{rating:5,reviewCount:1});
    const notes="/api/v1/workspace/inquiries/"+lead.id+"/notes";
    await request(app).post(notes).set("Cookie",builder.cookie).send({text:"Private follow-up information"}).expect(201);
    assert.equal((await request(app).get(notes).set("Cookie",builder.cookie).expect(200)).body.data.length,1);
    await request(app).get(notes).set("Cookie",buyer.cookie).expect(403);await request(app).get(notes).set("Cookie",outsider.cookie).expect(403);
    const notices=await request(app).get("/api/v1/workspace/notifications").set("Cookie",buyer.cookie).expect(200);assert.equal(JSON.stringify(notices.body).includes("Private follow-up information"),false);
    // A successful mobile reveal is recorded once, and the recipient gets the viewer's callback.
    const reveal="/api/v1/public/properties/"+listing.id+"/contact";
    await request(app).post(reveal).expect(401);
    const exposed=await request(app).post(reveal).set("Cookie",stranger.cookie).expect(200);assert.equal(exposed.body.data.phone,builder.phone);
    assert.equal(exposed.body.data.advertiser.name,builder.fullName);assert.equal(exposed.body.data.listing.title,listing.title);
    assert.equal(exposed.body.data.advertiser.email,undefined);assert.ok(exposed.body.data.inquiryId);
    const feedbackEndpoint="/api/v1/public/contact-reveals/inquiries/"+exposed.body.data.inquiryId+"/feedback";
    await request(app).post(feedbackEndpoint).send({callOutcome:"YES"}).expect(401);
    await request(app).post(feedbackEndpoint).set("Cookie",buyer.cookie).send({callOutcome:"YES"}).expect(404);
    await request(app).post(feedbackEndpoint).set("Cookie",outsider.cookie).send({purpose:"INVESTMENT"}).expect(404);
    await request(app).post(feedbackEndpoint).set("Cookie",stranger.cookie).send({purpose:"INVALID"}).expect(422);
    await request(app).post(feedbackEndpoint).set("Cookie",stranger.cookie).send({callOutcome:"YES"}).expect(200);
    await request(app).post(feedbackEndpoint).set("Cookie",stranger.cookie).send({purpose:"INVESTMENT"}).expect(200);
    const savedFeedback=(await db.workspaceItem.findUniqueOrThrow({where:{id:exposed.body.data.inquiryId}})).data as any;
    assert.equal(savedFeedback.contactFeedback.callOutcome,"YES");assert.equal(savedFeedback.contactFeedback.purpose,"INVESTMENT");
    await request(app).post(reveal).set("Cookie",stranger.cookie).expect(200);
    const restored=await request(app).post(reveal).set("Cookie",stranger.cookie).expect(200);
    assert.equal(restored.body.data.contactFeedback.purpose,"INVESTMENT");
    const views=await db.workspaceItem.findMany({where:{tenantId:tenant.id,ownerId:stranger.id,targetUserId:builder.id,data:{path:["source"],equals:"CONTACT_REVEAL"}},include:{enquiryEmail:true}});assert.equal(views.length,1);assert.ok(views[0].enquiryEmail);
    const inbox=await request(app).get("/api/v1/workspace/notifications").set("Cookie",builder.cookie).expect(200);const viewed=inbox.body.data.entries.find((entry:any)=>entry.action==="CONTACT_VIEWED");assert.equal(viewed.contactPhone,stranger.phone);assert.equal(viewed.message,stranger.fullName+" viewed your mobile number.");
    assert.equal(inbox.body.data.entries.some((entry:any)=>entry.action==="INTERNAL_NOTE"),false);
    const auto=views[0];assert.equal((await request(app).get("/api/v1/workspace/propertyInquiries/"+auto.id).set("Cookie",stranger.cookie).expect(200)).body.data.canEditContent,false);
    await request(app).patch("/api/v1/workspace/propertyInquiries/"+auto.id).set("Cookie",stranger.cookie).send({data:{phone:buyer.phone}}).expect(409);
    await request(app).patch("/api/v1/workspace/propertyInquiries/"+auto.id).set("Cookie",builder.cookie).send({status:"RENTED"}).expect(200);
    await request(app).post(endpoint).set("Cookie",stranger.cookie).send({...review,inquiryId:auto.id,stars:3}).expect(201);
    assert.deepEqual((await advertiserRatings(tenant.id,[builder.id])).get(builder.id),{rating:3.5,reviewCount:2});
    for(const [role,kind,collection] of [["DEALER","dealers","DEALER_PROFILES"],["PROFESSIONAL","professionals","SERVICE_PROFILES"],["VENDOR","materials","MATERIAL_PRODUCTS"],["BLUE_COLLAR_WORKER","workers","WORKER_PROFILES"]] as const){
      const recipient=await user(role),item=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:recipient.id,collection,status:kind==="dealers"?"VERIFIED":kind==="workers"?"AVAILABLE":"PUBLISHED",publicAt:new Date(),title:"Contact "+role,data:{phone:recipient.phone,publicContactConsent:true,city:"Chandigarh",privateTestField:"Private test data must not be exposed"}}});
      await request(app).post(`/api/v1/public/contact-reveals/${kind}/${item.id}`).set("Cookie",buyer.cookie).expect(200);
      assert.equal(await db.workspaceItem.count({where:{tenantId:tenant.id,ownerId:buyer.id,targetUserId:recipient.id,data:{path:["source"],equals:"CONTACT_REVEAL"}}}),1);
      const targetReviews="/api/v1/public/listing-profiles/"+recipient.id+"/reviews";
      const recipientInquiry=await db.workspaceItem.findFirstOrThrow({where:{tenantId:tenant.id,ownerId:buyer.id,targetUserId:recipient.id}});
      await request(app).post(targetReviews).set("Cookie",buyer.cookie).send({...review,inquiryId:recipientInquiry.id}).expect(403);
      await request(app).patch("/api/v1/workspace/"+(role==="DEALER"?"propertyInquiries":"serviceInquiries")+"/"+recipientInquiry.id).set("Cookie",recipient.cookie).send({status:"SOLD"}).expect(200);
      await request(app).post(targetReviews).set("Cookie",buyer.cookie).send({...review,stars:4,inquiryId:recipientInquiry.id}).expect(201);
      const peer=await user(role),peerInquiry=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:peer.id,targetUserId:recipient.id,collection:role==="DEALER"?"PROPERTY_INQUIRIES":"SERVICE_INQUIRIES",status:"RENTED",title:"Completed peer transaction",data:{}}});
      await request(app).post(targetReviews).set("Cookie",peer.cookie).send({...review,inquiryId:peerInquiry.id}).expect(403);
      // Old peer reviews must be excluded from public feeds and aggregates as well.
      await db.advertiserReview.create({data:{tenantId:tenant.id,advertiserId:recipient.id,reviewerId:peer.id,inquiryId:peerInquiry.id,stars:1,title:"Legacy peer review",body:review.body}});
      const visible=(await request(app).get(targetReviews).expect(200)).body.data;
      assert.equal(visible.reviewCount,1);assert.equal(visible.rating,4);assert.equal(visible.items.length,1);assert.equal(visible.distribution[4],1);assert.equal(visible.distribution[1],0);
      if(role!=="DEALER"){
        const profile=(await request(app).get("/api/v1/public/listing-profiles/"+recipient.id).expect(200)).body.data;
        assert.equal(profile.role,role);assert.equal(profile.directory,kind);assert.equal(profile.total,1);assert.equal(JSON.stringify(profile).includes(recipient.phone!),false);
        assert.equal(JSON.stringify(profile).includes("Private test data"),false);
        const ownListings=(await request(app).get(`/api/v1/public/${kind}/search?advertiser=${recipient.id}`).expect(200)).body.data;
        assert.equal(ownListings.items.length,1);assert.equal(ownListings.items[0].id,item.id);assert.equal(ownListings.items[0].data.advertiserId,recipient.id);
        await db.workspaceItem.update({where:{id:item.id},data:{status:"ARCHIVED"}});
        const completedProfile=(await request(app).get("/api/v1/public/listing-profiles/"+recipient.id).expect(200)).body.data;
        assert.equal(completedProfile.total,0);assert.equal(completedProfile.role,role);assert.equal(completedProfile.contact.id,"");
      }
    }
    const otherBuilder=await user("BUILDER"),completedBuilderLead=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:otherBuilder.id,targetUserId:builder.id,collection:"PROPERTY_INQUIRIES",status:"SOLD",title:"Completed builder transaction",data:{}}});
    await request(app).post(endpoint).set("Cookie",otherBuilder.cookie).send({...review,inquiryId:completedBuilderLead.id}).expect(403);
    const seeker=await user("WHITE_COLLAR_SEEKER"),job=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:buyer.id,collection:"JOBS",status:"PUBLISHED",publicAt:new Date(),title:"Example role",data:{}}});
    await db.domainProfile.create({data:{userId:seeker.id,role:"WHITE_COLLAR_SEEKER",jobSeekerProfile:{create:{searchable:true,contactVisibility:"After application"}}}});
    await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:seeker.id,parentId:job.id,collection:"JOB_APPLICATIONS",status:"SUBMITTED",title:"Application",data:{}}});
    await request(app).post("/api/v1/public/accounts/"+seeker.id+"/contact").set("Cookie",buyer.cookie).expect(200);
    await request(app).post("/api/v1/public/accounts/"+seeker.id+"/contact").set("Cookie",stranger.cookie).expect(403);
    await db.workspaceItem.update({where:{id:lead.id},data:{status:"CLOSED"}});assert.deepEqual((await advertiserRatings(tenant.id,[builder.id])).get(builder.id),{rating:3,reviewCount:1});
    await db.workspaceItem.update({where:{id:listing.id},data:{status:"SOLD_RENTED"}});
    const completedBuilderProfile=(await request(app).get("/api/v1/public/listing-profiles/"+builder.id).expect(200)).body.data;
    assert.equal(completedBuilderProfile.total,0);assert.equal(completedBuilderProfile.role,"BUILDER");
  }finally{env.PUBLIC_TENANT_ID=previousTenant;for(const id of [tenant.id,otherTenant.id]){await db.workspaceEvent.deleteMany({where:{tenantId:id}});await db.advertiserReview.deleteMany({where:{tenantId:id}});await db.workspaceItem.deleteMany({where:{tenantId:id}});await db.tenant.delete({where:{id}});}}
});
