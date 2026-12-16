import assert from "node:assert/strict";
import {test} from "node:test";
import {participantMarkerOffsets} from "../src/features/skilled-services/marker-layout";

test("coincident and nearby participants separate visually without changing their geographic inputs",()=>{
  for(const [worker,customer] of [[{x:130,y:150},{x:130,y:150}],[{x:175,y:150},{x:130,y:150}],[{x:130,y:150},{x:175,y:150}]] as const){
    const before=JSON.stringify([worker,customer]);
    const layout=participantMarkerOffsets(worker,customer);
    assert.equal(layout.separated,true);
    assert(Math.abs(worker.x+layout.worker[0]-customer.x-layout.customer[0])>=84);
    assert.equal(JSON.stringify([worker,customer]),before);
  }
  assert.deepEqual(participantMarkerOffsets({x:0,y:0},{x:200,y:0}),{worker:[0,0],customer:[0,0],separated:false});
  assert.equal(participantMarkerOffsets(undefined,{x:0,y:0}).separated,false);
});
