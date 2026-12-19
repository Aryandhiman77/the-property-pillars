import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {buildProject} from "./build-project.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),".."),require=createRequire(import.meta.url);
const entries=[
  {name:"propertypillars-api",pm2_env:{pm_cwd:resolve(root,"backend"),pm_exec_path:resolve(root,"backend/dist/server.js"),exec_interpreter:process.execPath,API_PORT:"4317"}},
  {name:"propertypillars-web",pm2_env:{pm_cwd:resolve(root,"frontend"),pm_exec_path:require.resolve("next/dist/bin/next"),exec_interpreter:process.execPath,PORT:"3317",NEXT_BUILD_DIR:".next-release-old"}},
  {name:"unrelated-app",pm2_env:{pm_cwd:"/another-project"}},
];
function harness({items=entries,failBuild=false}={}) {
  const calls=[];
  const execute=(command,args,options)=>{
    calls.push({command,args,options});
    if(command==="pm2"&&args[0]==="jlist")return {status:0,stdout:"[PM2] Version warning\n"+JSON.stringify(items)};
    return {status:failBuild&&args.includes("--workspace=frontend")?1:0};
  };
  return {calls,execute};
}
test("frontend build validates .next before automatically reloading only web and retaining server ports",async()=>{
  const {calls,execute}=harness();let validated=false;
  await buildProject({root,target:"frontend",platform:"linux",environment:{NEXT_BUILD_DIR:".next-release-stale"},execute,
    validate:async path=>{assert.equal(path,resolve(root,"frontend/.next"));assert.ok(!calls.some(call=>call.args[0]==="startOrReload"));validated=true;}});
  assert.ok(validated);
  assert.deepEqual(calls.filter(call=>call.command==="npm").map(call=>call.args),[["run","build:shared"],["run","build","--workspace=frontend"]]);
  const reload=calls.find(call=>call.args[0]==="startOrReload");
  assert.deepEqual(reload.args,["startOrReload","ecosystem.config.js","--only","propertypillars-web","--update-env"]);
  assert.equal(reload.options.env.TPP_WEB_PORT,"3317");
  assert.equal(reload.options.env.API_PROXY_TARGET,"http://127.0.0.1:4317");
  assert.equal(reload.options.env.NEXT_BUILD_DIR,undefined);
  assert.ok(!calls.some(call=>call.args.includes("unrelated-app")||call.args.includes("delete")));
});
test("a failed frontend build never reloads API or web even after API compilation succeeded",async()=>{
  const {calls,execute}=harness({failBuild:true});
  await assert.rejects(buildProject({root,target:"all",platform:"linux",environment:{},execute}),/PM2 was not reloaded/);
  assert.ok(calls.some(call=>call.args.includes("--workspace=backend")));
  assert.ok(!calls.some(call=>call.args[0]==="startOrReload"||call.args[0]==="save"));
});
test("an incomplete Next build cannot trigger a reload",async()=>{
  const {calls,execute}=harness();
  await assert.rejects(buildProject({root,target:"frontend",platform:"linux",environment:{},execute,validate:async()=>{throw Error("Missing runtime manifest");}}),/Missing runtime manifest/);
  assert.ok(!calls.some(call=>call.args[0]==="startOrReload"));
});
test("complete builds reload both apps, while local Windows builds never invoke PM2",async()=>{
  for(const platform of ["linux","win32"]){
    const {calls,execute}=harness();
    await buildProject({root,target:"all",platform,environment:{},execute,validate:async()=>{}});
    if(platform==="linux")assert.equal(calls.find(call=>call.args[0]==="startOrReload").args[3],"propertypillars-api,propertypillars-web");
    else assert.ok(!calls.some(call=>call.command==="pm2"));
  }
});
test("backend builds reload only API and full deploy can suppress duplicate reloads",async()=>{
  for(const skip of [false,true]){
    const {calls,execute}=harness();
    await buildProject({root,target:"backend",platform:"linux",environment:skip?{TPP_SKIP_PM2_RELOAD:"1"}:{},execute});
    if(skip)assert.ok(!calls.some(call=>call.command==="pm2"));
    else assert.equal(calls.find(call=>call.args[0]==="startOrReload").args[3],"propertypillars-api");
  }
});
test("a same-named PM2 app in another checkout is never restarted",async()=>{
  const items=entries.map(entry=>entry.name==="propertypillars-web"?{...entry,pm2_env:{...entry.pm2_env,pm_cwd:resolve(root,"../other-checkout/frontend")}}:entry);
  const {calls,execute}=harness({items});
  await assert.rejects(buildProject({root,target:"frontend",platform:"linux",environment:{},execute,validate:async()=>{}}),/another project folder/);
  assert.ok(!calls.some(call=>call.args[0]==="startOrReload"||call.args[0]==="delete"));
});
