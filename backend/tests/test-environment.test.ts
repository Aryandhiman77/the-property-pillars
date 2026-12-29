import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';

const bootstrap=new URL('./test-environment.mjs',import.meta.url).href;
function run(overrides:Record<string,string|undefined>,script='console.log("SAFE")'){
 const environment:NodeJS.ProcessEnv={...process.env,NODE_ENV:'test',DATABASE_URL:'postgresql://test:test@127.0.0.1:1/tpp_test_guard',...overrides};
 for(const key of Object.keys(environment))if(key.startsWith('RUN_'))delete environment[key];
 return spawnSync(process.execPath,['--import',bootstrap,'--input-type=module','-e',script],{env:environment,encoding:'utf8'});
}
test('test bootstrap defaults to an unavailable test database and refuses normal or remote databases',()=>{
 const safe=run({DATABASE_URL:undefined},'console.log(new URL(process.env.DATABASE_URL).port)');
 assert.equal(safe.status,0,safe.stderr);assert.equal(safe.stdout.trim(),'1');
 const original=run({DATABASE_URL:'postgresql://test:test@127.0.0.1:55433/the-property-pillar'});
 assert.notEqual(original.status,0);assert.match(original.stderr,/separately named/);
 const remote=run({DATABASE_URL:'postgresql://test:test@example.invalid:5432/tpp_test_remote'});
 assert.notEqual(remote.status,0);assert.match(remote.stderr,/loopback database/);
});
test('test bootstrap blocks external fetches and clears configured provider credentials before the API loader',()=>{
 const result=run({GEMINI_API_KEY:'must-not-be-used',SMTP_HOST:'external.invalid'},'import assert from "node:assert/strict";assert.equal(process.env.GEMINI_API_KEY,"");assert.equal(process.env.SMTP_HOST,"127.0.0.1");assert.throws(()=>fetch("https://example.invalid"),/External delivery is blocked/);console.log("SAFE")');
 assert.equal(result.status,0,result.stderr);assert.equal(result.stdout.trim(),'SAFE');
});
