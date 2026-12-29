import assert from "node:assert/strict";
import {test} from "node:test";
import {randomUUID} from "node:crypto";
import request from "supertest";
import sharp from "sharp";
import {roleSections, type ProfileRole} from "@the-property-pillar/contracts";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {prisma} from "../src/database/prisma.js";
import {sessionService} from "../src/services/session.service.js";

test("owners can remove saved profile attachments across roles", {skip: process.env.RUN_PROFILE_FILE_REMOVAL !== "1"}, async t => {
  assert.match(new URL(env.DATABASE_URL).pathname, /^\/tpp_test_/);
  const tenant = await prisma.tenant.create({data:{name:"Profile attachment fixture"}});
  t.after(async () => {
    await prisma.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});
    await prisma.user.deleteMany({where:{tenantId:tenant.id}});
    await prisma.tenant.delete({where:{id:tenant.id}});
  });
  const http = request(app);
  const png = await sharp({create:{width:12,height:12,channels:3,background:"#123456"}}).png().toBuffer();
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF");
  let foreignCookie = "";
  for (const role of Object.keys(roleSections) as ProfileRole[]) {
    const user = await prisma.user.create({data:{tenantId:tenant.id,role,fullName:"File fixture",passwordHash:"disabled",email:randomUUID()+"@example.invalid"}});
    const session = await sessionService.issue({userId:user.id,role,tenantId:tenant.id,passwordHash:"disabled"});
    const cookie = env.SESSION_COOKIE_NAME+"="+session.token;
    const read = () => http.get("/api/v1/profiles/me").set("Cookie",cookie).expect(200);
    let profile = (await read()).body.data;
    const fields = roleSections[role].flatMap(section => section.fields).filter(field => field.kind === "file");
    const representative = fields.find(f => ["PORTFOLIO","DOCUMENT","RESUME"].includes(f.use!)) ?? fields[0];
    const examples = role === "BUILDER" ? fields.filter(f => f.use === "DOCUMENT") : representative ? [representative] : [];
    for (const field of examples) {
      const isImage = field.use === "PORTFOLIO" || field.use === "IMAGE";
      const upload = async () => {
        const response = await http.post("/api/v1/profiles/files")
          .set("Cookie",cookie).type("application/octet-stream")
          .query({field:field.key,revision:profile.revision,name:isImage?"test.png":"test.pdf"})
          .send(isImage?png:pdf).expect(201);
        profile=(await read()).body.data;
        return response.body.data.id as string;
      };
      const older = await upload();
      const multiple = field.key === "reraCertificate" || field.use === "PORTFOLIO";
      const id = multiple ? await upload() : older;
      const url = "/api/v1/profiles/files/"+id;
      const scope = multiple && field.use !== "PORTFOLIO" ? "field" : "file";
      const remove = (who:string,rev:number,mode=scope) => http.delete(url).set("Cookie",who).query({revision:rev,scope:mode});
      if (foreignCookie) await remove(foreignCookie,profile.revision).expect(404);
      await remove(cookie,profile.revision-1).expect(409);
      if (field.use === "PORTFOLIO") await remove(cookie,profile.revision,"field").expect(422);
      await remove(cookie,profile.revision).expect(200);
      await http.get(url).set("Cookie",cookie).expect(404);
      profile=(await read()).body.data;
      if (multiple && field.use === "PORTFOLIO") {
        assert.equal(profile.values[field.key],older);
        await http.delete("/api/v1/profiles/files/"+older).set("Cookie",cookie).query({revision:profile.revision}).expect(200);
        profile=(await read()).body.data;
      }
      assert.equal(profile.values[field.key],null,role+" "+field.key);
    }
    foreignCookie ||= cookie;
  }
});
