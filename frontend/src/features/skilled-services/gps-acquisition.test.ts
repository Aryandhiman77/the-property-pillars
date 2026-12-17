import assert from "node:assert/strict";
import {test} from "node:test";
import {acquireServiceLocation} from "./gps";

function sensor(direct=false) {
  let receive: PositionCallback;
  let reject: PositionErrorCallback|null|undefined;
  const cleared:number[]=[],options:PositionOptions[]=[];
  const fix=(accuracy:number,timestamp=Date.now())=>({coords:{latitude:30.3365,longitude:76.8666,accuracy,speed:null,heading:null,altitude:null,altitudeAccuracy:null},timestamp}) as GeolocationPosition;
  const geo={watchPosition(ok:PositionCallback,fail?:PositionErrorCallback|null,o?:PositionOptions){receive=ok;reject=fail;options.push(o!);return 7;},clearWatch(id:number){cleared.push(id);},getCurrentPosition(ok:PositionCallback,_fail?:PositionErrorCallback|null,o?:PositionOptions){options.push(o!);if(direct)ok(fix(8));}};
  return {geo,cleared,options,emit(accuracy:number,timestamp=Date.now()){receive(fix(accuracy,timestamp));},deny(){reject?.({code:1} as GeolocationPositionError);}};
}
test("Safari direct pickup succeeds even when the watch has no readings",async()=>{
  const s=sensor(true);assert.equal((await acquireServiceLocation({},undefined,s.geo)).accuracy,8);
  assert.deepEqual(s.cleared,[7]);assert(s.options.every(o=>o.enableHighAccuracy&&o.maximumAge===0));
});
test("a usable fix settles quickly and a better reading wins before settling",async()=>{
  const s=sensor(),p=acquireServiceLocation({gpsSettleMs:15,gpsTimeoutMs:1000},undefined,s.geo);
  s.emit(500);s.emit(40);s.emit(30);assert.equal((await p).accuracy,30);assert.deepEqual(s.cleared,[7]);
});
test("stale or coarse signals cannot silently become a precise saved address",async()=>{
  const s=sensor(),p=acquireServiceLocation({gpsTimeoutMs:20},undefined,s.geo);
  s.emit(1,Date.now()-120000);s.emit(400);await assert.rejects(p,/400 m/);assert.deepEqual(s.cleared,[7]);
});
test("permission denial and cancellation clean up the native watch",async()=>{
  const s=sensor(),p=acquireServiceLocation({},undefined,s.geo);s.deny();await assert.rejects(p,/blocked/);assert.deepEqual(s.cleared,[7]);
  const other=sensor(),abort=new AbortController(),second=acquireServiceLocation({},abort.signal,other.geo);abort.abort();await assert.rejects(second,{name:"AbortError"});assert.deepEqual(other.cleared,[7]);
});
test("time spent answering the permission prompt does not consume the acquisition budget",async()=>{
  const s=sensor(),p=acquireServiceLocation({gpsTimeoutMs:20},undefined,s.geo);
  await new Promise(resolve=>setTimeout(resolve,40));
  s.emit(8);assert.equal((await p).accuracy,8);assert.deepEqual(s.cleared,[7]);
});
