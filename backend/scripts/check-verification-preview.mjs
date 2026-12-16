/** VPS release check: create and remove one reserved-number challenge; never register a real user. */
import assert from "node:assert/strict";
import {env} from "../src/config/env.ts";
import {prisma as db} from "../src/database/prisma.ts";
const site="https://thepropertypillar.com";
let challengeId,phone;
try{
  assert(["127.0.0.1","localhost"].includes(new URL(env.DATABASE_URL).hostname));
  const html=await fetch(site,{signal:AbortSignal.timeout(20000)}).then(response=>response.text());
  assert.match(html,/<a href="https:\/\/www\.itsoftexpert\.com\/"[^>]*>Developed by ItSoftExpert<\/a>/);
  if(env.verificationPreviewEnabled){
    const candidates=Array.from({length:100},(_,index)=>"+120255501"+String(index).padStart(2,"0"));
    const used=new Set((await db.user.findMany({where:{phone:{in:candidates}},select:{phone:true}})).map(user=>user.phone));
    phone=candidates.find(value=>!used.has(value));assert(phone);
    const response=await fetch(site+"/api/v1/auth/mobile/start",{method:"POST",headers:{Origin:site,"Content-Type":"application/json"},body:JSON.stringify({phone}),signal:AbortSignal.timeout(20000)});
    const result=await response.json();challengeId=result.data?.challengeId;
    assert.equal(response.status,200,JSON.stringify(result.error));
    assert.match(result.data.developmentCode,/^\d{6}$/);
    assert.match(response.headers.get("set-cookie")??"",/; Secure/);
    console.log(JSON.stringify({passed:true,footerLink:true,developmentOtpResponse:true,secureCookie:true,smsSent:false}));
  }else console.log(JSON.stringify({passed:true,footerLink:true,developmentOtpResponse:false,reason:"Configured .env mode is production"}));
}finally{
  if(challengeId&&phone)await db.mobileChallenge.deleteMany({where:{id:challengeId,phone}});
  await db.$disconnect();
}
