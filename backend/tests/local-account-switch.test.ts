import assert from "node:assert/strict";
import {test} from "node:test";
import type {Request} from "express";
import request from "supertest";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {localAccountSwitchAllowed} from "../src/routes/local-account-switch.js";
import {sessionService} from "../src/services/session.service.js";

test("account switching is opt-in, development-only and refuses forwarded external hosts and addresses",t=>{
  const original={mode:env.NODE_ENV,enabled:env.LOCAL_ACCOUNT_SWITCH_ENABLED,database:env.DATABASE_URL};
  t.after(()=>{env.NODE_ENV=original.mode;env.LOCAL_ACCOUNT_SWITCH_ENABLED=original.enabled;env.DATABASE_URL=original.database;});
  env.NODE_ENV="development";env.LOCAL_ACCOUNT_SWITCH_ENABLED=true;env.DATABASE_URL="postgresql://local:local@127.0.0.1:55433/local";
  const req=(headers:Record<string,string>={},remote="127.0.0.1")=>({socket:{remoteAddress:remote},get:(name:string)=>({host:"localhost:3000",...headers})[name]} as unknown as Request);
  assert(localAccountSwitchAllowed(req()));
  assert(!localAccountSwitchAllowed(req({host:"example.com"})));
  assert(!localAccountSwitchAllowed(req({"x-forwarded-host":"example.com"})));
  assert(!localAccountSwitchAllowed(req({"x-forwarded-for":"203.0.113.8, 127.0.0.1"})));
  assert(!localAccountSwitchAllowed(req({},"203.0.113.8")));
  env.NODE_ENV="production";assert(!localAccountSwitchAllowed(req()));
  env.NODE_ENV="development";env.LOCAL_ACCOUNT_SWITCH_ENABLED=false;assert(!localAccountSwitchAllowed(req()));
});

test("configured local accounts switch through normal sessions and revoke the previous browser session",{skip:process.env.RUN_LOCAL_ACCOUNT_SWITCH_CHECK!=="1"},async t=>{
  const original={mode:env.NODE_ENV,enabled:env.LOCAL_ACCOUNT_SWITCH_ENABLED};
  t.after(()=>{env.NODE_ENV=original.mode;env.LOCAL_ACCOUNT_SWITCH_ENABLED=original.enabled;});
  env.NODE_ENV="development";env.LOCAL_ACCOUNT_SWITCH_ENABLED=true;
  assert(["127.0.0.1","localhost"].includes(new URL(env.DATABASE_URL).hostname));
  const path="/api/v1/dev/account-switch";
  const get=()=>request(app).get(path).set("Host","localhost:3000");
  const picker=await get().expect(200);assert.match(picker.text,/Switch account/);
  assert.equal(picker.headers["referrer-policy"],"same-origin");
  assert.equal((picker.text.match(/<button name="role"/g)||[]).length,7);
  assert(!picker.text.includes('type="password"'));assert(!picker.text.includes('account-switch.local.json'));
  await request(app).get(path).set("Host","public.example").expect(404);
  await get().set("X-Forwarded-Host","public.example").expect(404);
  await get().set("X-Forwarded-For","203.0.113.7").expect(404);
  await request(app).post(path+"/access").set("Host","localhost:3000").set("Origin","http://example.invalid").send({role:"BUYER"}).expect(403);
  await request(app).post(path+"/access").set("Host","localhost:3000").set("Origin","http://localhost:3000").send({role:"ADMIN"}).expect(422);
  let cookie="";
  try{for(const role of ["BUYER","BUILDER","DEALER","VENDOR","PROFESSIONAL","WHITE_COLLAR_SEEKER","BLUE_COLLAR_WORKER"]){
    const previous=cookie;
    let action=request(app).post(path+"/access").set("Host","localhost:3000").set("Origin","http://localhost:3000");
    if(cookie)action=action.set("Cookie",cookie);
    const response=await action.send({role}).expect(303);assert.equal(response.headers.location,"/en/dashboard");
    const cookies=response.headers["set-cookie"] as unknown as string[];
    cookie=cookies.find(value=>value.startsWith(env.SESSION_COOKIE_NAME+"="))!.split(";")[0]!;
    const session=await request(app).get("/api/v1/auth/session").set("Cookie",cookie).expect(200);assert.equal(session.body.data.role,role);
    if(previous)await request(app).get("/api/v1/auth/session").set("Cookie",previous).expect(401);
  }}finally{if(cookie)await sessionService.revokeToken(decodeURIComponent(cookie.slice(cookie.indexOf("=")+1)));}
});
