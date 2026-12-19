import {spawnSync} from "node:child_process";
import {mkdir, writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {isAbsolute, relative, resolve, sep} from "node:path";
import {parsePm2ProcessList} from "./pm2-process-list.mjs";

export function inspectBuildProcesses(root, environment, execute = spawnSync, platform = process.platform) {
  if (platform !== "linux" || environment.TPP_SKIP_PM2_RELOAD === "1") return [];
  const result = execute("pm2", ["jlist"], {cwd:root, env:environment, encoding:"utf8"});
  if (result.error?.code === "ENOENT") return [];
  if (result.error || result.status !== 0) throw Error("Could not inspect PM2 before building. Check pm2 status.");
  return parsePm2ProcessList(result.stdout);
}

export async function reloadBuiltApps(root, target, entries, environment, execute = spawnSync) {
  const require = createRequire(resolve(root, "frontend/package.json"));
  const expected = {
    "propertypillars-api": {cwd:resolve(root,"backend"), script:resolve(root,"backend/dist/server.js")},
    "propertypillars-web": {cwd:resolve(root,"frontend"), script:require.resolve("next/dist/bin/next")},
  };
  const names = (target === "frontend" ? ["propertypillars-web"] : target === "backend" ? ["propertypillars-api"] : Object.keys(expected))
    .filter(name => entries.some(entry => entry.name === name));
  if (!names.length) {
    console.log("Build complete. No registered Property Pillar PM2 process to reload on this machine.");
    return;
  }
  // Check all selected processes before changing any of them. Never touch another checkout.
  for (const name of names) {
    const entry = entries.find(item => item.name === name), cwd = entry.pm2_env?.pm_cwd;
    const location = cwd && relative(root, cwd);
    if (!cwd || isAbsolute(location) || location === ".." || location.startsWith(".." + sep))
      throw Error(`${name} belongs to another project folder; it was not reloaded.`);
  }
  const run = args => {
    console.log("> pm2 " + args.join(" "));
    const result = execute("pm2", args, {cwd:root, env:environment, stdio:"inherit"});
    if (result.error || result.status !== 0) throw Error("PM2 command failed; check pm2 status and logs.");
  };
  for (const name of names) {
    const entry = entries.find(item => item.name === name), current = entry.pm2_env;
    if (current.pm_cwd !== expected[name].cwd || current.pm_exec_path !== expected[name].script || current.exec_interpreter !== (environment.TPP_NODE_BIN || process.execPath)) {
      const backup = resolve(root,".deployment/backups");
      await mkdir(backup,{recursive:true});
      await writeFile(resolve(backup,name+"-before-path-fix.json"),JSON.stringify(entry),{mode:0o600});
      run(["delete",name]);
    }
  }
  run(["startOrReload","ecosystem.config.js","--only",names.join(","),"--update-env"]);
  run(["save"]);
  console.log("Successful build is live in PM2: " + names.join(", "));
}
