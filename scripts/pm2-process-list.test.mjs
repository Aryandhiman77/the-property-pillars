import {test} from "node:test";
import assert from "node:assert/strict";
import {parsePm2ProcessList} from "./pm2-process-list.mjs";
test("PM2 version warnings do not prevent a scoped deployment from reading process paths",()=>{
 const entries=[{name:"propertypillars-api",pm2_env:{pm_cwd:"/old/apps/api"}}];
 assert.deepEqual(parsePm2ProcessList('[PM2] In-memory version is outdated\nRun pm2 update\n'+JSON.stringify(entries)+'\n'),entries);
 assert.deepEqual(parsePm2ProcessList('[]\n'),[]);
 assert.throws(()=>parsePm2ProcessList('[PM2] daemon unavailable'));
});
