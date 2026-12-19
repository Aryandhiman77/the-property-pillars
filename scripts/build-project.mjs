import {spawnSync} from "node:child_process";
import {dirname, resolve, isAbsolute, delimiter} from "node:path";
import {fileURLToPath} from "node:url";
import {validateNextBuild} from "./validate-next-build.mjs";
import {inspectBuildProcesses, reloadBuiltApps} from "./pm2-build.mjs";

const supported = version => {const [major,minor]=version.replace(/^v/,"").trim().split(".").map(Number);return major>22 || major===22&&minor>=13;};
export function selectBuildNode(entries, execute=spawnSync, version=process.versions.node) {
  // Reuse this project's supported runtime even when the SSH shell defaults to older Node.
  for (const name of ["propertypillars-web","propertypillars-api"]) {
    const candidate=entries.find(entry=>entry.name===name)?.pm2_env?.exec_interpreter;
    if (!candidate || !isAbsolute(candidate) || candidate===process.execPath) continue;
    const result=execute(candidate,["--version"],{encoding:"utf8"});
    if (!result.error && result.status===0 && supported(result.stdout || "")) return candidate;
  }
  if (!supported(version)) throw Error("This project needs Node >=22.13. Run nvm install 24 and nvm use 24, then build again.");
  return process.execPath;
}

export async function buildProject({root, target, environment = process.env, execute = spawnSync, platform = process.platform, validate = validateNextBuild}) {
  if (!["frontend","backend","all"].includes(target)) throw Error("Build target must be frontend, backend or all.");
  const entries = inspectBuildProcesses(root,environment,execute,platform);
  const buildNode = selectBuildNode(entries,execute);
  const api = entries.find(entry => entry.name === "propertypillars-api")?.pm2_env;
  const web = entries.find(entry => entry.name === "propertypillars-web")?.pm2_env;
  const apiPort = environment.TPP_API_PORT || api?.API_PORT || "4301";
  const webPort = environment.TPP_WEB_PORT || web?.PORT || "3301";
  if (![apiPort,webPort].every(port => /^\d+$/.test(String(port)) && Number(port)>0 && Number(port)<=65535)) throw Error("Invalid PM2 port.");
  const settings = {...environment, NODE_ENV:"production"};
  // A stale release environment must never redirect either build or serving.
  delete settings.NEXT_BUILD_DIR;
  if (entries.some(entry => ["propertypillars-api","propertypillars-web"].includes(entry.name))) {
    Object.assign(settings, {TPP_API_PORT:String(apiPort), TPP_WEB_PORT:String(webPort),
      API_PROXY_TARGET:environment.API_PROXY_TARGET || `http://127.0.0.1:${apiPort}`,
      TPP_NODE_BIN:buildNode, PATH:dirname(buildNode)+delimiter+(environment.PATH || process.env.PATH || "")});
  }
  const npm = args => {
    console.log("> npm " + args.join(" "));
    // npm_execpath avoids Windows .cmd quoting and preserves the active npm version.
    const executable = environment.npm_execpath ? buildNode : platform === "win32" ? "npm.cmd" : "npm";
    const argumentsList = environment.npm_execpath ? [environment.npm_execpath,...args] : args;
    const result = execute(executable, argumentsList, {cwd:root, env:settings, stdio:"inherit", shell:!environment.npm_execpath && platform === "win32"});
    if (result.error || result.status !== 0) throw Error("Build failed. PM2 was not reloaded.");
  };
  npm(["run","build:shared"]);
  if (target !== "frontend") npm(["run","build","--workspace=backend"]);
  if (target !== "backend") {
    npm(["run","build","--workspace=frontend"]);
    await validate(resolve(root,"frontend/.next"));
  }
  await reloadBuiltApps(root,target,entries,settings,execute);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await buildProject({root:resolve(dirname(fileURLToPath(import.meta.url)),".."),target:process.argv[2] || "all"});
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
