import assert from "node:assert/strict";
import {test,type TestContext} from "node:test";
import {runLocationStream} from "../src/features/skilled-services/location-stream";
import type {ServiceFix} from "../src/features/skilled-services/gps";
const drain=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
function fixture(t:TestContext){
  t.mock.timers.enable({apis:["Date","setTimeout","setInterval"],now:1800000000000});
  let latitude=30.335,watch:PositionCallback=()=>{};const options:PositionOptions[]=[],cleared:number[]=[];
  const position=()=>({coords:{latitude,longitude:76.865,accuracy:133,speed:null,heading:null,altitude:null,altitudeAccuracy:null},timestamp:Date.now()}) as GeolocationPosition;
  const geo={watchPosition:(ok:PositionCallback,_error:PositionErrorCallback,settings:PositionOptions)=>{watch=ok;options.push(settings);return 7;},getCurrentPosition:(ok:PositionCallback,_error:PositionErrorCallback,settings:PositionOptions)=>{options.push(settings);ok(position());},clearWatch:(id:number)=>cleared.push(id)} as unknown as Geolocation;
  return {geo,options,cleared,move:(next:number)=>{latitude=next;watch(position());}};
}
test("standard fresh polling keeps a stationary stream current and stops cleanly",async t=>{
  const f=fixture(t),sent:ServiceFix[]=[];
  const stream=runLocationStream({geo:f.geo,send:async fix=>{sent.push(fix);},report:()=>{}});
  await drain();const first=sent[0]!;
  for(let i=0;i<20;i++){t.mock.timers.tick(2000);await drain();}
  assert(sent.length>=20);assert(sent.at(-1)!.deviceAt>first.deviceAt);assert.equal(sent.at(-1)!.latitude,first.latitude);
  assert(f.options.every(option=>option.enableHighAccuracy===false&&option.maximumAge===0&&option.timeout===7000));
  stream.stop();const before=sent.length;t.mock.timers.tick(20000);await drain();assert.equal(sent.length,before);assert(f.cleared.includes(7));
});
test("a single sensor change during an in-flight publication is delivered afterward",async t=>{
  const f=fixture(t),sent:ServiceFix[]=[];let release:()=>void=()=>{};
  const stream=runLocationStream({geo:f.geo,send:fix=>{sent.push(fix);return sent.length===1?new Promise<void>(resolve=>{release=resolve;}):Promise.resolve();},report:()=>{}});
  t.mock.timers.tick(100);f.move(30.337);f.move(30.338);release();await drain();t.mock.timers.tick(2000);await drain();
  assert.equal(sent[1]!.latitude,30.338);assert(sent[1]!.sequence>sent[0]!.sequence);stream.stop();
});
test("temporary delivery failure retries automatically using the latest measured coordinates",async t=>{
  const f=fixture(t),sent:ServiceFix[]=[];
  const stream=runLocationStream({geo:f.geo,send:async fix=>{sent.push(fix);if(sent.length===1)throw Error("Synthetic network outage");},report:()=>{}});
  await drain();t.mock.timers.tick(1000);f.move(30.34);await drain();t.mock.timers.tick(3000);await drain();
  assert(sent.some(fix=>fix.latitude===30.34));assert.equal(f.cleared.length,0);stream.stop();
});
test("permission restoration restarts acquisition without a manual resume action",async t=>{
  const f=fixture(t),sent:ServiceFix[]=[];
  const stream=runLocationStream({geo:f.geo,send:async fix=>{sent.push(fix);},report:()=>{}});await drain();
  stream.permission("denied");const before=sent.length;t.mock.timers.tick(10000);await drain();assert.equal(sent.length,before);
  stream.permission("granted");await drain();assert(sent.length>before);stream.stop();
});
