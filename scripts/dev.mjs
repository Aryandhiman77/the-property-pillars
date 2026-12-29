import {spawn, spawnSync} from "node:child_process";
import {existsSync, readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {parseEnv} from "node:util";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const selection = process.argv[2];
if (selection && !["frontend", "backend"].includes(selection)) {
  throw new Error("Use npm run dev, npm run dev:frontend or npm run dev:backend.");
}
if (selection !== "backend") await import("./sync-maplibre-worker.mjs");
const readEnv = path => existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {};
const settings = {...readEnv(resolve(root, "backend/.env")), ...readEnv(resolve(root, ".env")), ...process.env};
const apiPort = settings.API_PORT || "4000";
const webPort = settings.PORT || "3000";
for (const port of [apiPort, webPort]) {
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error("Invalid development port.");
}
const environment = {
  ...settings,
  NODE_ENV: "development",
  API_PORT: apiPort,
  API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
  // Resolve shared contracts directly from TypeScript in dev; no prebuild or stale dist.
  NODE_OPTIONS: `${process.env.NODE_OPTIONS || ""} --conditions=development`.trim(),
};
if (selection !== "frontend" && String(environment.SKILLED_WORKER_INSTANT_SERVICE_ENABLED).toLowerCase() === "true") {
  const {ensureLocalRedis, localRedisUrl} = await import("./local-redis.mjs");
  environment.REDIS_URL ||= localRedisUrl;
  await ensureLocalRedis(environment);
  const {ensureLocalOsrm} = await import("./local-osrm.mjs");
  await ensureLocalOsrm(environment);
}
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) continue;
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {stdio: "ignore", windowsHide: true});
    } else {
      try { process.kill(-child.pid, "SIGTERM"); } catch { /* Already stopped. */ }
    }
  }
}
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => stop());
process.once("exit", () => stop(process.exitCode || 0));
function start(folder, entry, args) {
  const cwd = resolve(root, folder);
  const require = createRequire(resolve(cwd, "package.json"));
  const child = spawn(process.execPath, [require.resolve(entry), ...args], {
    cwd, env: environment, stdio: "inherit", windowsHide: true, detached: process.platform !== "win32",
  });
  children.push(child);
  child.once("error", error => { console.error(`${folder}: ${error.message}`); stop(1); });
  child.once("exit", (code, signal) => {
    if (!stopping) {
      console.error(`${folder} stopped (${signal || code}).`);
      stop(code || 1);
    }
  });
}
console.log(`Development mode${selection ? `: ${selection}` : ""}. Press Ctrl+C to stop.`);
if (!selection || selection === "backend") start("backend", "tsx/cli", ["watch", "src/server.ts"]);
if (!selection || selection === "frontend") {
  console.log(`Website: http://localhost:${webPort}`);
  // Shared NodeNext contracts use .js specifiers for TypeScript source files.
  start("frontend", "next/dist/bin/next", ["dev", "--hostname", "127.0.0.1", "--port", webPort]);
}
