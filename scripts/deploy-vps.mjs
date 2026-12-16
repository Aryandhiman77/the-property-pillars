/**
 * From repository root on the VPS: node scripts/deploy-vps.mjs
 * Preview commands without changes: node scripts/deploy-vps.mjs --plan
 */
import {spawnSync} from "node:child_process";
import {readFile,mkdir,writeFile,access,unlink} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {parseEnv} from "node:util";
import {createRequire} from "node:module";
import {validateNextBuild} from "./validate-next-build.mjs";
import {parsePm2ProcessList} from "./pm2-process-list.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),".."),plan=process.argv.includes("--plan"),activateExisting=process.argv.includes("--activate-existing");
const [major,minor]=process.versions.node.split(".").map(Number);
if(major<22 || major===22&&minor<13)throw Error("Node.js >=22.13 is required. With nvm: nvm install 24 && nvm use 24");
const apiPort=process.env.TPP_API_PORT||"4301",webPort=process.env.TPP_WEB_PORT||"3301";
if(!/^\d+$/.test(apiPort)||!/^\d+$/.test(webPort)||[apiPort,webPort].some(p=>Number(p)<1||Number(p)>65535))throw Error("Invalid deployment port.");
const release=activateExisting?(await readFile(resolve(root,".deployment/active-web-build"),"utf8")).trim():".next-release-"+new Date().toISOString().replace(/[-:.TZ]/g,"");
if(!/^\.next-release-\d+$/.test(release))throw Error("Invalid release directory");
const environment={...process.env,NODE_ENV:"production",TPP_API_NODE_ENV:"production",API_PROXY_TARGET:"http://127.0.0.1:"+apiPort,
  NEXT_BUILD_DIR:release,TPP_NODE_BIN:process.execPath,TPP_API_PORT:apiPort,TPP_WEB_PORT:webPort};
function run(command,args) {
  console.log("\n> "+command+" "+args.join(" "));
  if(plan)return;
  const result=spawnSync(command,args,{cwd:root,env:environment,stdio:"inherit"});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error(command+" failed with exit code "+result.status+". Later deployment steps were not run.");
}
async function check(url,validate,html=false) {
  let last;
  for(let attempt=0;attempt<10;attempt++){
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(8000),redirect:"follow"});
      if(!response.ok)throw Error("HTTP "+response.status);
      const data=html?await response.text():await response.json();
      if(!validate(data))throw Error("Expected response data missing");
      console.log("Passed: "+url);return;
    }catch(error){last=error;if(attempt<9)await new Promise(r=>setTimeout(r,1500));}
  }
  throw Error("Deployment check failed: "+url+" ("+last.message+")");
}
if(!plan&&process.platform!=="linux")throw Error("Run this command on the Linux VPS; use --plan locally.");
if(!plan) {
  await access(resolve(root,".env"));
  for(const file of ["backend/data/delivery-cities.json.gz","backend/data/nearby-places.json.gz","backend/data/marketplace-seed.json.gz","backend/data/marketplace-seed.manifest.json"])
    await access(resolve(root,file));
}
if(!activateExisting){
run("npm",["ci","--include=dev"]);
run("npm",["run","build:shared"]);
run("npm",["exec","--workspace=backend","--","prisma","migrate","deploy"]);
run("npm",["run","locations:check","--workspace=backend"]);
const currentCatalogue=await access(resolve(root,"backend/data/current-catalogue.json.gz")).then(()=>true,()=>false);
if(currentCatalogue){
  run(process.execPath,["--env-file=.env","--import","tsx","backend/scripts/seed-marketplace.mjs","--file","backend/data/current-catalogue.json.gz","--apply"]);
  run(process.execPath,["--env-file=.env","--import","tsx","backend/scripts/current-catalogue-assets.mjs","--apply"]);
}else run("npm",["run","seed:marketplace","--workspace=backend"]);
const tsconfigPath=resolve(root,"frontend/tsconfig.json"),originalTsconfig=await readFile(tsconfigPath,"utf8");
run("npm",["run","build"]);
if(!plan){
  const before=JSON.parse(originalTsconfig),after=JSON.parse(await readFile(tsconfigPath,"utf8"));
  const extras=(after.include??[]).filter(value=>!(before.include??[]).includes(value));
  const expected={...after,include:before.include};
  if(JSON.stringify(expected)===JSON.stringify(before)&&extras.every(value=>value===release+"/types/**/*.ts"))await writeFile(tsconfigPath,originalTsconfig);
}
}
if(!plan) {
  await validateNextBuild(resolve(root,"frontend",release));
  const result=spawnSync("pm2",["--version"],{cwd:root,env:environment,stdio:"ignore"});
  if(result.error||result.status!==0)run("npm",["install","--global","pm2"]);
  await mkdir(resolve(root,".deployment"),{recursive:true});
  // The running web process keeps its old build until the new build has succeeded.
  await writeFile(resolve(root,".deployment/active-web-build"),release+"\n");
  // PM2 reload can retain the old executable after apps/* moves to frontend/backend.
  // Recreate only this application's processes if their entry point or cwd changed.
  const processes=spawnSync("pm2",["jlist"],{cwd:root,env:environment,encoding:"utf8"});
  if(processes.status!==0)throw Error("Could not inspect Property Pillar process paths");
  const entries=parsePm2ProcessList(processes.stdout),require=createRequire(import.meta.url);
  const desired={"propertypillars-api":{cwd:resolve(root,"backend"),script:resolve(root,"backend/dist/server.js")},"propertypillars-web":{cwd:resolve(root,"frontend"),script:require.resolve("next/dist/bin/next")}};
  for(const [name,expected] of Object.entries(desired)){
    const entry=entries.find(item=>item.name===name),current=entry?.pm2_env;
    if(current&&(current.pm_cwd!==expected.cwd||current.pm_exec_path!==expected.script)){
      await writeFile(resolve(root,".deployment/backups",name+"-before-path-fix.json"),JSON.stringify(entry),{mode:0o600});
      run("pm2",["delete",name]);
    }
  }
}
run("pm2",["startOrReload","ecosystem.config.js","--update-env"]);
if(!plan) {
  await check("http://127.0.0.1:"+apiPort+"/api/v1/health/ready",d=>!!d);
  const cityQuery="/api/v1/locations/delivery-cities?country=IN&q=Mumbai";
  await check("http://127.0.0.1:"+apiPort+cityQuery,d=>d.data?.some(c=>c.name==="Mumbai"));
  await check("http://127.0.0.1:"+webPort+cityQuery,d=>d.data?.some(c=>c.name==="Mumbai"));
  await check("http://127.0.0.1:"+webPort+"/",html=>/<html[\s>]/i.test(html),true);
}
run("pm2",["save"]);
run("pm2",["status"]);
if(!plan) {
  const fileEnv=parseEnv(await readFile(resolve(root,".env"),"utf8"));
  const publicUrl=process.env.TPP_PUBLIC_URL||fileEnv.NEXT_PUBLIC_SITE_URL;
  if(publicUrl?.startsWith("https://"))await check(publicUrl.replace(/\/$/,"")+"/api/v1/locations/delivery-cities?country=IN&q=Mumbai",d=>d.data?.some(c=>c.name==="Mumbai"));
  const liveVerification=resolve(root,".deployment/verify-live-once");
  if(await access(liveVerification).then(()=>true,()=>false)){
    run(process.execPath,["--env-file=.env","--import","tsx","backend/scripts/check-production-live.mjs"]);
    await unlink(liveVerification);
  }
  console.log("\nSeed, build and PM2 reload completed. Web build: "+release);
}

