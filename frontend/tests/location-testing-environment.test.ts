import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {test} from "node:test";

test("location testing needs a development runtime and explicit development configuration",()=>{
  const moduleUrl=new URL("../src/features/skilled-services/location-testing.ts",import.meta.url).href;
  for(const [runtime,configuredFlag,expected] of [
    ["development","true",true],
    ["development","false",false],
    ["production","true",false],
    ["development","",false],
  ] as const){
    const child=spawnSync(process.execPath,["--import","tsx","--input-type=module","-e",`const {locationTestingEnabled}=await import(${JSON.stringify(moduleUrl)});process.stdout.write(String(locationTestingEnabled));`],{encoding:"utf8",env:{...process.env,NODE_ENV:runtime,NEXT_PUBLIC_LOCATION_TESTING_ENABLED:configuredFlag}});
    assert.equal(child.status,0,child.stderr);
    assert.equal(child.stdout,String(expected),`${runtime}/${configuredFlag}`);
  }
});
