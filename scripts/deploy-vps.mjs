/**
 * From repository root on the VPS: node scripts/deploy-vps.mjs
 * Preview commands without changes: node scripts/deploy-vps.mjs --plan
 */
import {spawnSync} from "node:child_process";
import {readFile,mkdir,writeFile,access} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {parseEnv} from "node:util";
import {validateNextBuild} from "./validate-next-build.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),".."),plan=process.argv.includes("--plan");
const [major,minor]=process.versions.node.split(".").map(Number);
if(major<22 || major===22&&minor<13)throw Error("Node.js >=22.13 is required. With nvm: nvm install 24 && nvm use 24");
const pkg=JSON.parse(await readFile(resolve(root,"package.json"),"utf8"));
const apiPort=process.env.TPP_API_PORT||"4301",webPort=process.env.TPP_WEB_PORT||"3301";
if(!/^\d+$/.test(apiPort)||!/^\d+$/.test(webPort)||[apiPort,webPort].some(p=>Number(p)<1||Number(p)>65535))throw Error("Invalid deployment port.");
const release=".next-release-"+new Date().toISOString().replace(/[-:.TZ]/g,"");
const environment={...process.env,NODE_ENV:"production",API_PROXY_TARGET:"http://127.0.0.1:"+apiPort,
  NEXT_BUILD_DIR:release,TPP_NODE_BIN:process.execPath,TPP_API_PORT:apiPort,TPP_WEB_PORT:webPort};
const pnpm=["--yes",pkg.packageManager];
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
  for(const file of ["apps/api/data/delivery-cities.json.gz","apps/api/data/nearby-places.json.gz","apps/api/data/marketplace-seed.json.gz","apps/api/data/marketplace-seed.manifest.json"])
    await access(resolve(root,file));
}
run("npx",[...pnpm,"install","--frozen-lockfile","--prod=false"]);
run("npx",[...pnpm,"--filter","@the-property-pillar/contracts","build"]);
run("npx",[...pnpm,"--filter","@the-property-pillar/api","exec","prisma","generate"]);
run("npx",[...pnpm,"--filter","@the-property-pillar/api","exec","prisma","migrate","deploy"]);
run("npx",[...pnpm,"--filter","@the-property-pillar/api","exec","node","--import","tsx","scripts/check-location-catalog.mjs"]);
run("npx",[...pnpm,"--filter","@the-property-pillar/api","exec","node","--import","tsx","scripts/seed-marketplace.mjs","--apply"]);
run("npx",[...pnpm,"exec","turbo","run","build","--force","--env-mode=loose"]);
if(!plan) {
  await validateNextBuild(resolve(root,"apps/web",release));
  const result=spawnSync("pm2",["--version"],{cwd:root,env:environment,stdio:"ignore"});
  if(result.error||result.status!==0)run("npm",["install","--global","pm2"]);
  await mkdir(resolve(root,".deployment"),{recursive:true});
  // The running web process keeps its old build until the new build has succeeded.
  await writeFile(resolve(root,".deployment/active-web-build"),release+"\n");
}
run("pm2",["startOrReload","ecosystem.config.js","--update-env"]);
if(!plan) {
  await check("http://127.0.0.1:"+apiPort+"/api/v1/health/ready",d=>!!d);
  const cityQuery="/api/v1/locations/delivery-cities?country=IN&q=Mumbai";
  await check("http://127.0.0.1:"+apiPort+cityQuery,d=>d.data?.some(c=>c.name==="Mumbai"));
  await check("http://127.0.0.1:"+webPort+cityQuery,d=>d.data?.some(c=>c.name==="Mumbai"));
  await check("http://127.0.0.1:"+webPort+"/en",html=>/<html[\s>]/i.test(html),true);
}
run("pm2",["save"]);
run("pm2",["status"]);
if(!plan) {
  const fileEnv=parseEnv(await readFile(resolve(root,".env"),"utf8"));
  const publicUrl=process.env.TPP_PUBLIC_URL||fileEnv.NEXT_PUBLIC_SITE_URL;
  if(publicUrl?.startsWith("https://"))await check(publicUrl.replace(/\/$/,"")+"/api/v1/locations/delivery-cities?country=IN&q=Mumbai",d=>d.data?.some(c=>c.name==="Mumbai"));
  console.log("\nSeed, build and PM2 reload completed. Web build: "+release);
}

