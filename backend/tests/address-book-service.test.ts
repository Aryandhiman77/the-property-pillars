import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import request from "supertest";
import type { AppRole } from "../src/types/auth.js";

test(
  "private shared address book and address-first worker enquiries",
  { skip: process.env.RUN_ADDRESS_BOOK_CHECK !== "1", timeout: 180000 },
  async (t) => {
    const { app } = await import("../src/app.js"),
      { prisma: db } = await import("../src/database/prisma.js"),
      { env } = await import("../src/config/env.js"),
      { sessionService } = await import("../src/services/session.service.js"),
      { publicWorkerArea } =
        await import("../src/skilled-services/discovery.js");
    const url = new URL(env.DATABASE_URL);
    assert.equal(url.hostname, "127.0.0.1");
    assert.equal(url.port, "55433");
    const tenant = await db.tenant.create({
        data: {
          id: "address-book-test-" + randomUUID(),
          name: "Isolated address book verification",
        },
      }),
      previous = env.PUBLIC_TENANT_ID;
    env.PUBLIC_TENANT_ID = tenant.id;
    type Actor = { id: string; cookie: string };
    const actor = async (role: AppRole): Promise<Actor> => {
      const user = await db.user.create({
          data: {
            tenantId: tenant.id,
            role,
            fullName: "Address fixture " + role,
            phone: "+1202555" + String(1000 + Math.floor(Math.random() * 8000)),
            phoneVerifiedAt: new Date(),
            passwordHash: "address-test-only",
          },
        }),
        session = await sessionService.issue({
          tenantId: tenant.id,
          userId: user.id,
          role,
          passwordHash: user.passwordHash!,
        });
      return {
        id: user.id,
        cookie: env.SESSION_COOKIE_NAME + "=" + session.token,
      };
    };
    const post = (who: Actor, path: string, data: object) =>
        request(app)
          .post("/api/v1" + path)
          .set("Cookie", who.cookie)
          .set("Origin", env.allowedOrigins[0]!)
          .send(data),
      get = (who: Actor, path: string) =>
        request(app)
          .get("/api/v1" + path)
          .set("Cookie", who.cookie),
      patch = (who: Actor, path: string, data: object) =>
        request(app)
          .patch("/api/v1" + path)
          .set("Cookie", who.cookie)
          .set("Origin", env.allowedOrigins[0]!)
          .send(data);
    const input = {
      name: "Home contact",
      mobile: "+12025550190",
      addressLine1: "12 Example Street",
      addressLine2: "Sector 17",
      landmark: "Near the test park",
      city: "Chandigarh",
      state: "Chandigarh",
      countryCode: "IN",
      postalCode: "160017",
      latitude: 30.745,
      longitude: 76.795,
      accuracy: null,
      source: "MANUAL",
      isDefault: false,
      pinConfirmed: true,
    };
    try {
      const buyer = await actor("BUYER"),
        other = await actor("OWNER"),
        worker = await actor("BLUE_COLLAR_WORKER"),
        admin = await actor("ADMIN");
      let address: { id: string; updatedAt: string };
      await t.test("first GPS address is partial, idempotent, postal-required and guarded at service submission",async()=>{
        const customer=await actor("BUYER"),gpsWorker=await actor("BLUE_COLLAR_WORKER");
        await get(gpsWorker,"/profiles/me").expect(200);
        const location={latitude:input.latitude,longitude:input.longitude,accuracy:20,addressLine1:"",addressLine2:"",city:input.city,state:input.state,countryCode:input.countryCode,postalCode:input.postalCode};
        await post(customer,"/account/addresses/from-location",{...location,postalCode:""}).expect(422);
        await post(customer,"/account/addresses/from-location",{...location,accuracy:1001}).expect(422);
        const responses=await Promise.all(Array.from({length:3},()=>post(customer,"/account/addresses/from-location",location)));
        assert.equal(responses.filter(response=>response.status===201).length,1);
        assert(responses.every(response=>[200,201].includes(response.status)));
        const initial=responses[0]!.body.data.address;
        assert.equal(initial.isDefault,true);assert.equal(initial.addressLine1,"");assert.equal(initial.landmark,"");
        assert.equal(await db.userAddress.count({where:{userId:customer.id}}),1);
        const corrected=(await post(customer,"/account/addresses/from-location",{...location,city:"Postal city",county:"Postal county"}).expect(200)).body.data.address;
        assert.equal(corrected.city,initial.city);assert.equal(corrected.county,initial.county);
        assert.equal(corrected.updatedAt,initial.updatedAt,"later location pickups must not update the first address");
        const restored=(await post(customer,"/account/addresses/from-location",location).expect(200)).body.data.address;
        initial.updatedAt=restored.updatedAt;
        await post(customer,"/skilled-worker-services/contact",{workerId:worker.id,source:"HIRE",idempotencyKey:randomUUID(),request:{mode:"NORMAL",addressId:initial.id,addressUpdatedAt:initial.updatedAt,workType:"Repair a wooden door",description:"Repair the wooden door hinges",contactName:input.name,contactPhone:input.mobile,destinationAddress:"Submitted placeholder address",city:input.city,locality:input.city,destinationSource:"MANUAL",destinationConfirmed:true,shareAddressConsent:true}}).expect(422).expect(response=>assert.equal(response.body.error.code,"ADDRESS_INCOMPLETE"));
        await patch(customer,"/account/addresses/"+initial.id,{...input,updatedAt:initial.updatedAt,postalCode:""}).expect(422);
        const complete=(await patch(customer,"/account/addresses/"+initial.id,{...input,updatedAt:initial.updatedAt}).expect(200)).body.data;
        const second=(await post(customer,"/account/addresses/from-location",{...location,latitude:20,accuracy:135}).expect(200)).body.data.address;
        assert.equal(second.id,initial.id);assert.equal(second.isDefault,true);
        assert.equal(await db.userAddress.count({where:{userId:customer.id}}),1);
        const repeat=(await post(customer,"/account/addresses/from-location",{...location,latitude:20.00001,accuracy:135}).expect(200)).body.data.address;
        assert.equal(repeat.id,initial.id,"a different location must not create another automatic address");
        assert.equal((await db.userAddress.findUniqueOrThrow({where:{id:initial.id}})).latitude,complete.latitude,"later location capture must not overwrite an existing address");
        const manual=(await post(customer,"/account/addresses",{...input,name:"Manually added office",latitude:20,isDefault:false}).expect(201)).body.data;
        assert.notEqual(manual.id,initial.id);
        assert.equal(await db.userAddress.count({where:{userId:customer.id}}),2,"explicit manual additions remain available");
        assert.equal((await get(customer,"/account/addresses").expect(200)).body.data.autoSaveEligible,false);
        await post(gpsWorker,"/account/addresses/from-location",location).expect(201);
        const profile=(await get(gpsWorker,"/profiles/me").expect(200)).body.data;
        assert.equal(profile.values.latitude,location.latitude);assert.equal(profile.values.longitude,location.longitude);
        assert.equal(profile.values.sharedAddressPostalCode,location.postalCode);
        assert(!profile.completion.incompleteSections.flatMap((section:{missing:string[]})=>section.missing).includes("My addresses"));
        const before=await db.domainProfile.findFirstOrThrow({where:{userId:gpsWorker.id,role:"BLUE_COLLAR_WORKER"},include:{workerProfile:true}});
        await post(gpsWorker,"/account/addresses/from-location",{...location,county:"New county metadata"}).expect(200);
        const after=await db.domainProfile.findFirstOrThrow({where:{id:before.id},include:{workerProfile:true}});
        assert.equal(after.workerProfile?.workerAddress,before.workerProfile?.workerAddress,"county enrichment must not invalidate approved profile text");
        assert.equal(after.revision,before.revision);
        const labelled=(await post(gpsWorker,"/account/addresses/from-location",{...location,addressLine1:"GPS Centre, GPS Road, GPS Village",landmark:"GPS Centre"}).expect(200)).body.data.address;
        assert.equal(labelled.addressLine1,"");assert.equal(labelled.landmark,"");
        const retained=await db.domainProfile.findFirstOrThrow({where:{id:before.id},include:{workerProfile:true}});
        assert.equal(retained.workerProfile?.workerAddress,before.workerProfile?.workerAddress);assert.equal(retained.revision,before.revision);
        const mappedCustomer=await actor("BUYER");
        const mapped=(await post(mappedCustomer,"/account/addresses/from-location",{...location,addressLine1:"Example Centre, Example Road, Example Village",landmark:"Example Centre"}).expect(201)).body.data.address;
        assert.equal(mapped.landmark,"Example Centre");assert.equal(mapped.addressLine1,"Example Centre, Example Road, Example Village");assert.equal(mapped.city,location.city);
      });
      await t.test(
        "address fields, ownership, default selection and stale edits are enforced",
        async () => {
          await request(app).get("/api/v1/account/addresses").expect(401);
          await post(buyer, "/account/addresses", {
            ...input,
            pinConfirmed: false,
          }).expect(422);
          const response = await post(
            buyer,
            "/account/addresses",
            input,
          ).expect(201);
          address = response.body.data;
          assert.equal(response.body.data.isDefault, true);
          const list = await get(buyer, "/account/addresses").expect(200);
          assert.match(list.headers["cache-control"], /private.*no-store/);
          assert.equal(list.body.data.items.length, 1);
          assert.equal(
            (await get(other, "/account/addresses").expect(200)).body.data.items
              .length,
            0,
          );
          await patch(other, "/account/addresses/" + address.id, {
            ...input,
            updatedAt: address.updatedAt,
          }).expect(404);
          const updated = await patch(
            buyer,
            "/account/addresses/" + address.id,
            {
              ...input,
              name: "Updated home contact",
              updatedAt: address.updatedAt,
            },
          ).expect(200);
          await patch(buyer, "/account/addresses/" + address.id, {
            ...input,
            updatedAt: address.updatedAt,
          }).expect(409);
          address = updated.body.data;
          const second = (
            await post(buyer, "/account/addresses", {
              ...input,
              name: "Office contact",
              isDefault: true,
            }).expect(201)
          ).body.data;
          assert.equal(
            await db.userAddress.count({
              where: { userId: buyer.id, isDefault: true },
            }),
            1,
          );
          assert.equal(
            (
              await db.userAddress.findUniqueOrThrow({
                where: { id: second.id },
              })
            ).isDefault,
            true,
          );
          const user = await db.user.findUniqueOrThrow({
            where: { id: buyer.id },
          });
          assert.equal(user.profileLocation, null);
          assert.equal(user.privateLocation, null);
          const fresh=(await get(buyer,"/account/addresses").expect(200)).body.data.items.find((item:{id:string})=>item.id===address.id);
          await patch(other,`/account/addresses/${address.id}/default`,{updatedAt:fresh.updatedAt}).expect(404);
          const promoted=(await patch(buyer,`/account/addresses/${address.id}/default`,{updatedAt:fresh.updatedAt}).expect(200)).body.data;
          assert.equal(promoted.isDefault,true);
          assert.equal(await db.userAddress.count({where:{userId:buyer.id,isDefault:true}}),1);
          await patch(buyer,`/account/addresses/${address.id}/default`,{updatedAt:fresh.updatedAt}).expect(409);
          address=promoted;
        },
      );
      await t.test(
        "every marketplace role can maintain its own private addresses",
        async () => {
          for (const role of [
            "OWNER",
            "DEALER",
            "BUILDER",
            "PROFESSIONAL",
            "VENDOR",
            "WHITE_COLLAR_SEEKER",
            "BLUE_COLLAR_WORKER",
          ] as AppRole[]) {
            const who = await actor(role);
            await post(who, "/account/addresses", input).expect(201);
            assert.equal(
              (await get(who, "/account/addresses").expect(200)).body.data.items
                .length,
              1,
            );
          }
        },
      );
      const area = publicWorkerArea("Chandigarh", "IN")!;
      await db.domainProfile.create({
        data: {
          userId: worker.id,
          role: "BLUE_COLLAR_WORKER",
          verification: "VERIFIED",
          workerProfile: {
            create: {
              travel: true,
              latitude: 30.735,
              longitude: 76.785,
              workerAddress: "Private permanent worker address",
              rate: 300,
              currency: "INR",
              rateType: "Hourly",
            },
          },
        },
      });
      await db.workspaceItem.create({
        data: {
          tenantId: tenant.id,
          ownerId: worker.id,
          collection: "WORKER_PROFILES",
          title: "Fixture carpenter",
          status: "AVAILABLE",
          publicAt: new Date(),
          data: {
            city: "Chandigarh",
            countryCode: "IN",
            trade: "Carpenter",
            publicLatitude: area.latitude,
            publicLongitude: area.longitude,
            publicContactConsent: true,
          },
        },
      });
      await t.test(
        "phone popup creates one unconfirmed contact enquiry and Hire adds real details to the same record",
        async () => {
          for (const who of [worker, admin])
            await post(who, "/skilled-worker-services/contact", {
              workerId: worker.id,
              source: "CALL",
              idempotencyKey: randomUUID(),
              phoneOnly: true,
            }).expect(403);
          const first = (
            await post(buyer, "/skilled-worker-services/contact", {
              workerId: worker.id,
              source: "CALL",
              idempotencyKey: randomUUID(),
              phoneOnly: true,
            }).expect(200)
          ).body.data;
          assert(first.phone);
          assert.equal(first.service.contactOnly, true);
          assert.equal(first.service.permissions.accept, false);
          await post(
            worker,
            "/skilled-worker-services/" + first.service.id + "/accept",
            { consent: false },
          ).expect(422);
          const repeated = (
            await post(buyer, "/skilled-worker-services/contact", {
              workerId: worker.id,
              source: "SHOW_NUMBER",
              idempotencyKey: randomUUID(),
              phoneOnly: true,
            }).expect(200)
          ).body.data;
          assert.equal(repeated.service.id, first.service.id);
          const foreign = (
            await post(other, "/account/addresses", input).expect(201)
          ).body.data;
          const hire = {
            addressUpdatedAt:(await db.userAddress.findUniqueOrThrow({where:{id:address.id}})).updatedAt.toISOString(),
            mode: "NORMAL",
            addressId: address.id,
            workType: "Repair the wooden door",
            description: "Repair the wooden door and align its hinges.",
            contactName: "Client-supplied value",
            contactPhone: "+12025550191",
            destinationAddress: "Client supplied placeholder",
            city: "Chandigarh",
            locality: "Sector 17",
            destinationSource: "MANUAL",
            destinationConfirmed: true,
            shareAddressConsent: true,
          };
          await post(buyer, "/skilled-worker-services/contact", {
            workerId: worker.id,
            source: "HIRE",
            idempotencyKey: randomUUID(),
            request: { ...hire, addressId: foreign.id },
          }).expect(404);
          await post(buyer,"/skilled-worker-services/contact",{workerId:worker.id,source:"HIRE",idempotencyKey:randomUUID(),request:{...hire,addressUpdatedAt:new Date(0).toISOString()}}).expect(409);
          const confirmed = (
            await post(buyer, "/skilled-worker-services/contact", {
              workerId: worker.id,
              source: "HIRE",
              idempotencyKey: randomUUID(),
              request: hire,
            }).expect(200)
          ).body.data.service;
          assert.equal(confirmed.id, first.service.id);
          assert.equal(confirmed.contactOnly, false);
          assert.equal(
            await db.skilledWorkerService.count({
              where: {
                tenantId: tenant.id,
                requesterId: buyer.id,
                workerId: worker.id,
              },
            }),
            1,
          );
          const row = await db.skilledWorkerService.findUniqueOrThrow({
            where: { id: confirmed.id },
          });
          assert.equal(row.contactName, "Updated home contact");
          assert.equal(row.contactPhone, input.mobile);
          assert.equal(row.latitude, input.latitude);
          assert(row.destinationAddress.includes(input.addressLine1));
          assert.equal(
            await db.skilledServiceDelivery.count({
              where: {
                serviceId: row.id,
                eventName: "service:request:created",
              },
            }),
            1,
          );
          await post(
            worker,
            "/skilled-worker-services/" + confirmed.id + "/accept",
            { consent: false },
          ).expect(200);
          await post(
            buyer,
            "/skilled-worker-services/" + confirmed.id + "/cancel",
            { reason: "Isolated test finished" },
          ).expect(200);
        },
      );
      await t.test("live-arrival Hire uses an owned confirmed saved pin without fresh customer GPS",{skip:process.env.RUN_SAVED_PIN_INSTANT_CHECK!=="1"},async()=>{
        const customer=await actor("BUYER");
        const partial=(await post(customer,"/account/addresses/from-location",{latitude:20,longitude:76.8,accuracy:135,addressLine1:"",addressLine2:"",city:input.city,state:input.state,countryCode:input.countryCode,postalCode:input.postalCode}).expect(201)).body.data.address;
        const saved=(await post(customer,"/account/addresses",input).expect(201)).body.data;
        const hire={mode:"INSTANT",addressId:saved.id,addressUpdatedAt:saved.updatedAt,workType:"Repair the wooden door",description:"Repair the wooden door and align its hinges.",contactName:"Client placeholder",contactPhone:"+12025550191",destinationAddress:"Client supplied placeholder",city:"Placeholder city",locality:"Placeholder area",destinationSource:"MANUAL",destinationConfirmed:true,shareAddressConsent:true};
        const send=(body:object)=>post(customer,"/skilled-worker-services/contact",{workerId:worker.id,source:"HIRE",idempotencyKey:randomUUID(),request:body});
        await send({...hire,addressId:address.id}).expect(404);
        await send({...hire,addressId:randomUUID()}).expect(404);
        await send({...hire,addressUpdatedAt:new Date(0).toISOString()}).expect(409);
        await send({...hire,shareAddressConsent:false}).expect(422);
        await send({...hire,addressId:partial.id,addressUpdatedAt:partial.updatedAt}).expect(422).expect(response=>assert.equal(response.body.error.code,"ADDRESS_INCOMPLETE"));
        const {addressId:_addressId,addressUpdatedAt:_addressUpdatedAt,...unsaved}=hire;
        await send({...unsaved,latitude:input.latitude,longitude:input.longitude}).expect(422);
        const created=await send(hire);assert.equal(created.status,200,JSON.stringify(created.body.error));
        const service=created.body.data.service;
        const row=await db.skilledWorkerService.findUniqueOrThrow({where:{id:service.id}});
        assert.equal(row.mode,"INSTANT");assert.equal(row.latitude,input.latitude);assert.equal(row.longitude,input.longitude);
        assert.equal(row.destinationSource,"MANUAL");assert.equal(row.customerLocation,null);
        assert.equal(row.contactName,input.name);assert.equal(row.contactPhone,input.mobile);assert(row.destinationAddress.includes(input.addressLine1));
        // Customer destination selection must not weaken the worker's live GPS requirement.
        await post(worker,`/skilled-worker-services/${service.id}/accept`,{consent:true,transportMode:"DRIVE"}).expect(422);
        assert.equal((await db.skilledWorkerService.findUniqueOrThrow({where:{id:service.id}})).status,"PENDING");
      });
      await t.test("worker accepts from an owned saved address without creating a GPS observation",{skip:process.env.RUN_SAVED_WORKER_ORIGIN_CHECK!=="1"},async()=>{
        const customer=await actor("BUYER");
        const destination=(await post(customer,"/account/addresses",input).expect(201)).body.data;
        const requestBody={mode:"INSTANT",addressId:destination.id,addressUpdatedAt:destination.updatedAt,workType:"Selected address start",description:"Repair a door using a saved starting address.",contactName:input.name,contactPhone:input.mobile,destinationAddress:input.addressLine1,city:input.city,locality:input.addressLine2,destinationConfirmed:true,shareAddressConsent:true,destinationSource:"MANUAL"};
        const service=(await post(customer,"/skilled-worker-services/contact",{workerId:worker.id,source:"HIRE",idempotencyKey:randomUUID(),request:requestBody}).expect(200)).body.data.service;
        const origin=await db.userAddress.create({data:{...input,tenantId:tenant.id,userId:worker.id,name:"Worker starting address",latitude:30.735,longitude:76.785}});
        const incomplete=await db.userAddress.create({data:{...input,tenantId:tenant.id,userId:worker.id,name:"Unconfirmed worker address",pinConfirmed:false}});
        const accept=(body:object)=>post(worker,`/skilled-worker-services/${service.id}/accept`,body);
        const selected={consent:true,workerAddressId:origin.id,workerAddressUpdatedAt:origin.updatedAt.toISOString()};
        await accept({...selected,workerAddressId:destination.id,workerAddressUpdatedAt:destination.updatedAt}).expect(404);
        await accept({...selected,workerAddressUpdatedAt:new Date(0).toISOString()}).expect(409);
        await accept({...selected,workerAddressId:incomplete.id,workerAddressUpdatedAt:incomplete.updatedAt.toISOString()}).expect(422);
        await accept({...selected,initialFix:{latitude:30.735,longitude:76.785,accuracy:8,deviceAt:Date.now(),sequence:1}}).expect(422);
        await accept({...selected,consent:false}).expect(422);
        const accepted=(await accept(selected).expect(200)).body.data;
        assert.equal(accepted.status,"ACCEPTED");assert.equal(accepted.tracking.source,"ADDRESS");
        const row=await db.skilledWorkerService.findUniqueOrThrow({where:{id:service.id},include:{tracking:true}});
        const stored=row.acceptanceLocation as {source:string;latitude:number;accuracy?:number;deviceAt?:number};
        assert.equal(stored.source,"ADDRESS");assert.equal(stored.latitude,origin.latitude);assert.equal(stored.accuracy,undefined);assert.equal(stored.deviceAt,undefined);
        const {serviceRedis,pointKey}=await import("../src/skilled-services/runtime.js");
        assert.equal(await (await serviceRedis()).get(pointKey(service.id)),null);
        const snapshot=(await get(customer,`/skilled-worker-services/${service.id}/tracking`).expect(200)).body.data;
        assert.equal(snapshot.trackingStatus,"SELECTED_ADDRESS");assert.equal(snapshot.selectedOrigin.latitude,origin.latitude);assert.equal(snapshot.point,undefined);
        assert.equal((await db.user.findUniqueOrThrow({where:{id:worker.id}})).privateLocation,null);
        assert.equal((await db.workerProfile.findFirstOrThrow({where:{profile:{userId:worker.id}}})).workerAddress,"Private permanent worker address");
        await db.userAddress.update({where:{id:origin.id},data:{latitude:20}});
        assert.equal((await get(customer,`/skilled-worker-services/${service.id}/tracking`).expect(200)).body.data.selectedOrigin.latitude,origin.latitude);
        await get(other,`/skilled-worker-services/${service.id}/tracking`).expect(404);
        const another=(await post(other,"/account/addresses",input).expect(201)).body.data;
        const pending=(await post(other,"/skilled-worker-services/contact",{workerId:worker.id,source:"HIRE",idempotencyKey:randomUUID(),request:{...requestBody,addressId:another.id,addressUpdatedAt:another.updatedAt}}).expect(200)).body.data.service;
        await post(worker,`/skilled-worker-services/${pending.id}/accept`,selected).expect(409);
        await post(customer,`/skilled-worker-services/${service.id}/cancel`,{reason:"Saved worker origin test finished"}).expect(200);
        const stopped=(await get(customer,`/skilled-worker-services/${service.id}/tracking`).expect(200)).body.data;
        assert.equal(stopped.trackingStatus,"STOPPED");assert.equal(stopped.selectedOrigin,undefined);
      });
      await t.test(
        "customer pin yields approximate km without exposing the private worker pin",
        async () => {
          const value = (
            await request(app)
              .get("/api/v1/public/workers/search")
              .query({
                latitude: input.latitude,
                longitude: input.longitude,
                nearCity: input.city,
                nearCountry: "IN",
              })
              .expect(200)
          ).body.data;
          assert(value.items[0].data.approximateDistanceKm > 0);
          assert.doesNotMatch(
            JSON.stringify(value),
            /30\.735|76\.785|Private permanent worker address/,
          );
        },
      );
      await t.test("address deletion checks ownership, promotes the next default and allows an empty book",async()=>{
        const who=await actor("BUYER");
        const first=(await post(who,"/account/addresses",{...input,name:"Delete home"}).expect(201)).body.data;
        const second=(await post(who,"/account/addresses",{...input,name:"Delete office"}).expect(201)).body.data;
        const remove=(person:Actor,id:string)=>request(app).delete("/api/v1/account/addresses/"+id).set("Cookie",person.cookie).set("Origin",env.allowedOrigins[0]!);
        await remove(other,first.id).expect(404);
        assert.equal((await get(who,"/account/addresses").expect(200)).body.data.items.length,2);
        await remove(who,first.id).expect(200);
        const remaining=(await get(who,"/account/addresses").expect(200)).body.data.items;
        assert.equal(remaining.length,1);assert.equal(remaining[0].id,second.id);assert.equal(remaining[0].isDefault,true);
        await remove(who,first.id).expect(404);
        await remove(who,second.id).expect(200);
        const empty=(await get(who,"/account/addresses").expect(200)).body.data;
        assert.deepEqual(empty.items,[]);assert.equal(empty.autoSaveEligible,false);
        const pickup={latitude:input.latitude,longitude:input.longitude,accuracy:20,addressLine1:"Automatic street",addressLine2:"",city:input.city,state:input.state,countryCode:input.countryCode,postalCode:input.postalCode};
        const stopped=(await post(who,"/account/addresses/from-location",pickup).expect(200)).body.data;
        assert.equal(stopped.created,false);assert.equal(stopped.address,null);
        assert.equal(await db.userAddress.count({where:{userId:who.id}}),0,"a deleted address must not be regenerated by location pickup");
        await post(who,"/account/addresses",{...input,name:"Explicit replacement"}).expect(201);
        assert.equal(await db.userAddress.count({where:{userId:who.id}}),1);
      });
    } finally {
      env.PUBLIC_TENANT_ID = previous;
      await db.advertiserReview.deleteMany({ where: { tenantId: tenant.id } });
      await db.skilledServiceDelivery.deleteMany({
        where: { service: { tenantId: tenant.id } },
      });
      await db.skilledServiceTracking.deleteMany({
        where: { service: { tenantId: tenant.id } },
      });
      await db.skilledWorkerService.deleteMany({
        where: { tenantId: tenant.id },
      });
      await db.workspaceItem.deleteMany({ where: { tenantId: tenant.id } });
      await db.domainProfile.deleteMany({
        where: { user: { tenantId: tenant.id } },
      });
      await db.productSpecificationDefinition.deleteMany({
        where: { tenantId: tenant.id },
      });
      await db.tenant.delete({ where: { id: tenant.id } });
      await (
        await import("../src/skilled-services/runtime.js")
      ).closeServiceRedis();
      await db.$disconnect();
    }
  },
);
