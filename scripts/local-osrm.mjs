import { spawn } from "node:child_process";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  stat,
  readdir,
} from "node:fs/promises";
import {
  existsSync,
  openSync,
  closeSync,
  createReadStream,
  createWriteStream,
} from "node:fs";
import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { freemem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { localRedisSettings } from "./local-redis.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  cache = join(root, "tmp", "local-osrm"),
  dataRoot = join(root, ".runtime", "osrm");
const version = "26.11.0",
  windows = process.platform === "win32";
const binaryArchive = join(cache, `node_osrm-v${version}-win32-x64.tar.gz`);
const sourceArchive = join(cache, `source-v${version}.tar.gz`);
const binaryHash =
  "a94d8b02b4df0fb3436fc3891de862a132bf5b8f90d5697ddbad63ce82559921";
const sourceHash =
  "d08387e3cb2faad4acdcfaca6ebdacc7faab16e73662c2a6a9558b7450908372";
const sourceRoot = join(cache, "source", `osrm-backend-${version}`);
const nativeRoot = join(cache, "bin", "binding_napi_v8");
async function hash(file, algorithm = "sha256") {
  const result = createHash(algorithm);
  for await (const chunk of createReadStream(file)) result.update(chunk);
  return result.digest("hex");
}
function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      windowsHide: true,
      stdio: "inherit",
      ...options,
    });
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0
        ? resolve()
        : reject(Error("Routing setup command failed: " + command)),
    );
  });
}
async function download(url, file, expected) {
  if (existsSync(file)) {
    if ((await hash(file)) !== expected)
      throw Error("Routing archive checksum mismatch");
    return;
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw Error("Routing tool download failed");
  await pipeline(
    Readable.fromWeb(response.body),
    createWriteStream(file + ".download"),
  );
  if ((await hash(file + ".download")) !== expected)
    throw Error("Routing tool checksum mismatch");
  await rename(file + ".download", file);
}
async function tools(settings) {
  if (settings.OSRM_NATIVE_BIN) return resolve(settings.OSRM_NATIVE_BIN);
  if (!windows) return "";
  if (!existsSync(join(nativeRoot, "osrm-routed.exe"))) {
    await mkdir(join(cache, "bin"), { recursive: true });
    await download(
      `https://github.com/Project-OSRM/osrm-backend/releases/download/v${version}/node_osrm-v${version}-8-win32-x64-Release.tar.gz`,
      binaryArchive,
      binaryHash,
    );
    await run("tar", ["-xzf", binaryArchive, "-C", join(cache, "bin")]);
  }
  return nativeRoot;
}
const executable = (bin, name) =>
  bin ? join(bin, name + (windows ? ".exe" : "")) : name;
async function health(url) {
  try {
    const response = await fetch(new URL("/", url), {
      signal: AbortSignal.timeout(1200),
    });
    return (await response.json()).code === "InvalidUrl";
  } catch {
    return false;
  }
}
export async function ensureLocalOsrm(settings = localRedisSettings()) {
  const url = new URL(settings.OSRM_BASE_URL || "http://127.0.0.1:5000");
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return;
  if (await health(url)) {
    console.log("Local road routing is ready.");
    return;
  }
  await mkdir(cache, { recursive: true });
  const selection = join(
    dataRoot,
    existsSync(join(dataRoot, "active-native.json"))
      ? "active-native.json"
      : "active.json",
  );
  if (!existsSync(selection))
    throw Error(
      "Routing data is missing. Run npm run routing:local:prepare first.",
    );
  const active = JSON.parse(await readFile(selection, "utf8"));
  if (!/^[a-z0-9-]+$/.test(active.version))
    throw Error("Invalid routing dataset selection");
  const directory = join(dataRoot, active.version),
    metadata = JSON.parse(
      await readFile(join(directory, "manifest.json"), "utf8"),
    );
  if (metadata.algorithm !== "MLD" || metadata.profile !== "driving")
    throw Error("Select a prepared MLD driving dataset");
  const bin = await tools(settings),
    log = openSync(join(cache, "server.log"), "a");
  const child = spawn(
    executable(bin, "osrm-routed"),
    [
      "--algorithm",
      "mld",
      "--mmap",
      "--ip",
      "127.0.0.1",
      "--port",
      url.port || "5000",
      "--threads",
      "1",
      "--verbosity",
      "NONE",
      join(directory, "region.osrm"),
    ],
    {
      cwd: directory,
      windowsHide: true,
      detached: true,
      stdio: ["ignore", log, log],
    },
  );
  closeSync(log);
  let failure;
  child.once("error", (error) => (failure = error));
  child.unref();
  for (let attempt = 0; attempt < 60; attempt++) {
    if (failure)
      throw Error(
        "Could not start native OSRM. Check OSRM_NATIVE_BIN and tmp/local-osrm/server.log.",
      );
    if (await health(url)) {
      await writeFile(
        join(cache, "runtime.json"),
        JSON.stringify({
          pid: child.pid,
          dataset: active.version,
          port: Number(url.port || 5000),
        }),
      );
      console.log(
        `Private road routing ready on 127.0.0.1:${url.port || 5000}.`,
      );
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw Error(
    "Local routing did not become ready; inspect tmp/local-osrm/server.log",
  );
}
async function publicExtract(region) {
  const directory = join(cache, "sources"),
    file = join(directory, region + ".osm.pbf"),
    manifest = file + ".json",
    url = `https://download.openstreetmap.fr/extracts/asia/india/${region}.osm.pbf`;
  await mkdir(directory, { recursive: true });
  if (existsSync(file) && existsSync(manifest)) {
    const metadata = JSON.parse(await readFile(manifest, "utf8"));
    if ((await hash(file)) === metadata.sha256) return file;
    throw Error("Cached public road source checksum mismatch");
  }
  const expected = /^[a-f0-9]{32}/i
    .exec(
      (
        await (
          await fetch(url + ".md5", { signal: AbortSignal.timeout(30000) })
        ).text()
      ).trim(),
    )?.[0]
    ?.toLowerCase();
  if (!expected) throw Error("Road source checksum is unavailable");
  for (let attempt = 0; attempt < 3; attempt++) {
    const offset = existsSync(file + ".download")
      ? (await stat(file + ".download")).size
      : 0;
    try {
      const response = await fetch(url, {
        headers: offset ? { Range: `bytes=${offset}-` } : {},
        signal: AbortSignal.timeout(240000),
      });
      if (!response.ok) throw Error("Road source download failed");
      await pipeline(
        Readable.fromWeb(response.body),
        createWriteStream(file + ".download", {
          flags: offset && response.status === 206 ? "a" : "w",
        }),
      );
      break;
    } catch (error) {
      if (attempt === 2) throw error;
      console.log("Retrying public road extract:", region);
    }
  }
  if ((await hash(file + ".download", "md5")) !== expected)
    throw Error("Road source checksum mismatch");
  await rename(file + ".download", file);
  await writeFile(
    manifest,
    JSON.stringify({
      source: url,
      downloadedAt: new Date().toISOString(),
      md5: expected,
      sha256: await hash(file),
    }),
  );
  return file;
}
export async function prepareLocalOsrm(settings = localRedisSettings()) {
  if (freemem() < 512 * 1024 ** 2)
    throw Error(
      "At least 512 MiB free memory is needed to prepare this small routing region",
    );
  await mkdir(cache, { recursive: true });
  await mkdir(dataRoot, { recursive: true });
  const bin = await tools(settings);
  const profile =
    settings.OSRM_CAR_PROFILE || join(sourceRoot, "profiles", "car.lua");
  if (!existsSync(profile)) {
    await download(
      `https://codeload.github.com/Project-OSRM/osrm-backend/tar.gz/refs/tags/v${version}`,
      sourceArchive,
      sourceHash,
    );
    await mkdir(join(cache, "source"), { recursive: true });
    await run("tar", ["-xzf", sourceArchive, "-C", join(cache, "source")]);
  }
  const sources = await Promise.all([
    publicExtract("haryana"),
    publicExtract("punjab"),
  ]);
  // Existing verified Chandigarh raw data can be reused; it is never overwritten.
  const candidates = (await readdir(dataRoot))
    .filter((name) => name.startsWith("chandigarh-"))
    .sort()
    .reverse();
  let chandigarh;
  for (const name of candidates) {
    const file = join(dataRoot, name, "region.osm.pbf");
    if (existsSync(file)) {
      const manifest = JSON.parse(
        await readFile(join(dataRoot, name, "manifest.json"), "utf8"),
      );
      if ((await hash(file)) === manifest.sha256) {
        chandigarh = file;
        break;
      }
    }
  }
  sources.push(chandigarh || (await publicExtract("chandigarh")));
  const name =
      "ambala-chandigarh-" + new Date().toISOString().replace(/\D/g, ""),
    directory = join(dataRoot, name);
  await mkdir(directory);
  const python = settings.OSRM_PYTHON || "python",
    environment = { ...process.env, PYTHONPATH: join(dataRoot, "tools") };
  await run(python, ["-c", "import osmium"], { env: environment });
  await run(
    python,
    [
      join(root, "scripts", "osrm-clip-region.py"),
      "--output",
      join(directory, "region.osm.pbf"),
      "--bbox",
      "76.55,30.1,77.1,30.9",
      ...sources,
    ],
    { env: environment },
  );
  await run(
    executable(bin, "osrm-extract"),
    ["region.osm.pbf", "--profile", profile, "--threads", "1"],
    { cwd: directory },
  );
  await run(
    executable(bin, "osrm-partition"),
    ["region.osrm", "--threads", "1"],
    { cwd: directory },
  );
  await run(
    executable(bin, "osrm-customize"),
    ["region.osrm", "--threads", "1"],
    { cwd: directory },
  );
  await run(
    executable(bin, "osrm-routed"),
    [
      "region.osrm",
      "--algorithm",
      "mld",
      "--mmap",
      "--trial",
      "--threads",
      "1",
      "--verbosity",
      "ERROR",
    ],
    { cwd: directory },
  );
  await writeFile(
    join(directory, "manifest.json"),
    JSON.stringify(
      {
        version: name,
        engineVersion: version,
        algorithm: "MLD",
        profile: "driving",
        bbox: [76.55, 30.1, 77.1, 30.9],
        source:
          "OpenStreetMap public state extracts (Haryana, Punjab, Chandigarh)",
        license: "OpenStreetMap ODbL",
        createdAt: new Date().toISOString(),
        sha256: await hash(join(directory, "region.osm.pbf")),
        coverageNote:
          "Regional road coverage; unsupported areas return NoRoute/NoSegment rather than a fabricated line.",
      },
      null,
      2,
    ),
  );
  await writeFile(
    join(dataRoot, "active-native.json"),
    JSON.stringify({ version: name }),
  );
  console.log("Prepared and selected real regional roads:", name);
}
if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  try {
    if (process.argv[2] === "prepare") await prepareLocalOsrm();
    else await ensureLocalOsrm();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
