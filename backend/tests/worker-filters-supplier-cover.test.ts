import {test} from "node:test";
import assert from "node:assert/strict";
import {workerDiscoveryQuery} from "../src/skilled-services/discovery.js";
import {supplierCover} from "../src/materials/supplier-cover.js";

test("worker categories accept legacy single and repeated checkbox selections",()=>{
 assert.deepEqual(workerDiscoveryQuery.parse({trade:"Carpenter"}).trade,["Carpenter"]);
 assert.deepEqual(workerDiscoveryQuery.parse({trade:["Carpenter","Plumber"],rating:"4",minPrice:"100",maxPrice:"1500",currency:"INR"}).trade,["Carpenter","Plumber"]);
 assert.deepEqual(workerDiscoveryQuery.parse({trade:""}).trade,[]);
 assert.deepEqual(workerDiscoveryQuery.parse({}).trade,[]);
 assert(!workerDiscoveryQuery.safeParse({trade:[{}]}).success);
 assert(!workerDiscoveryQuery.safeParse({trade:Array(61).fill("Carpenter")}).success);
 assert(!workerDiscoveryQuery.safeParse({rating:6}).success);
 assert(!workerDiscoveryQuery.safeParse({minPrice:-1}).success);
});

test("supplier cover prefers selected public upload and retains a published photo fallback",()=>{
 const photo="https://example.test/material.jpg";
 assert.deepEqual(supplierCover("public cover",[photo]),{cover:"/api/v1/profiles/files/public%20cover",coverFallback:photo});
 assert.deepEqual(supplierCover(undefined,["https://example.test/demo.mp4",photo]),{cover:photo,coverFallback:photo});
 assert.deepEqual(supplierCover(undefined,["javascript:bad.png","data:image/png;base64,abc","//untrusted.test/a.jpg"]),{cover:null,coverFallback:null});
 assert.deepEqual(supplierCover(undefined,null),{cover:null,coverFallback:null});
});
