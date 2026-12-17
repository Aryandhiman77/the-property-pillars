import {
  mkdir,
  readFile,
  writeFile,
  stat,
  statfs,
  open,
} from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { freemem, cpus } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import {regions, assertResources, checkIndiaRoutes} from "./osrm-regions.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  base = resolve(root, ".runtime/osrm");
const image =
  "ghcr.io/project-osrm/osrm-backend:v26.11.0-debian@sha256:e1929ae2818226284d7ef007329098a30851c11528ab3712bc9c8d68da78278b";
const argumentsMap = Object.fromEntries(
  process.argv
    .slice(3)
    .filter((v) => v.startsWith("--"))
    .map((v) => {
      const [key, ...rest] = v.slice(2).split("=");
      return [key, rest.join("=") || true];
    }),
);
const command = process.argv[2] || "help",
  region = argumentsMap.region || "india";
function run(args) {
  return new Promise((accept, reject) => {
    const child = spawn("docker", args, {
      cwd: root,
      stdio: "inherit",
      windowsHide: true,
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? accept()
        : reject(new Error("OSRM container exited " + code)),
    );
  });
}
function fields(buffer) {
  let offset = 0;
  const result = {};
  function integer() {
    let n = 0,
      shift = 0,
      byte;
    do {
      if (offset >= buffer.length || shift > 63)
        throw Error("Invalid protobuf");
      byte = buffer[offset++];
      n += (byte & 127) * 2 ** shift;
      shift += 7;
    } while (byte & 128);
    return n;
  }
  while (offset < buffer.length) {
    const key = integer(),
      wire = key % 8,
      id = Math.floor(key / 8);
    if (wire === 0) result[id] = integer();
    else if (wire === 2) {
      const length = integer();
      result[id] = buffer.subarray(offset, offset + length);
      offset += length;
    } else throw Error("Unexpected protobuf type");
  }
  return result;
}
async function bounds(file) {
  const handle = await open(file);
  try {
    const prefix = Buffer.alloc(4);
    await handle.read(prefix, 0, 4, 0);
    const length = prefix.readUInt32BE();
    if (length < 8 || length > 65536) throw Error("Invalid PBF header");
    const header = Buffer.alloc(length);
    await handle.read(header, 0, length, 4);
    const h = fields(header);
    if (
      h[1]?.toString() !== "OSMHeader" ||
      !Number.isInteger(h[3]) ||
      h[3] > 32 * 1024 ** 2
    )
      throw Error("Not an OSM PBF");
    const blob = Buffer.alloc(h[3]);
    await handle.read(blob, 0, blob.length, 4 + length);
    const b = fields(blob),
      decoded = fields(
        b[1] || inflateSync(b[3], { maxOutputLength: 32 * 1024 ** 2 }),
      );
    if (!decoded[1])
      return new Promise((accept, reject) => {
        const child = spawn(
          process.env.OSRM_PYTHON || "python",
          [resolve(root, "scripts/osrm-pbf-bounds.py"), file],
          {
            env: { ...process.env, PYTHONPATH: resolve(base, "tools") },
            windowsHide: true,
          },
        );
        let output = "";
        child.stdout.on("data", (data) => (output += data));
        child.stderr.pipe(process.stderr);
        child.on("error", reject);
        child.on("exit", (code) => {
          if (code !== 0)
            reject(
              Error("Install the isolated osmium bounds tool as documented"),
            );
          else
            try {
              accept(JSON.parse(output));
            } catch (error) {
              reject(error);
            }
        });
      });
    const box = fields(decoded[1]),
      signed = (value) => (value % 2 ? -(value + 1) / 2 : value / 2) / 1e9;
    return [signed(box[1]), signed(box[4]), signed(box[2]), signed(box[3])];
  } finally {
    await handle.close();
  }
}
async function download(url, file) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(2 * 60 * 60 * 1000),
  });
  if (!response.ok) throw Error("Dataset download failed: " + response.status);
  await pipeline(
    Readable.fromWeb(response.body),
    createWriteStream(file, { flags: "wx" }),
  );
}
async function current(version) {
  const selected = version
    ? { version }
    : JSON.parse(await readFile(resolve(base, "active.json"), "utf8"));
  if (!/^[a-z0-9-]+$/.test(selected.version))
    throw Error("Invalid dataset selection");
  const directory = resolve(base, selected.version);
  if (!directory.startsWith(base + "/") && !directory.startsWith(base + "\\"))
    throw Error("Unsafe dataset path");
  const metadata = JSON.parse(
    await readFile(resolve(directory, "manifest.json"), "utf8"),
  );
  if (
    metadata.profile !== "driving" ||
    metadata.algorithm !== "MLD" ||
    metadata.image !== image
  )
    throw Error(
      "Dataset/profile/image mismatch; prepare with the pinned runtime version.",
    );
  await stat(resolve(directory, "region.osrm.partition"));
  await stat(resolve(directory, "region.osrm.cells"));
  return { directory, metadata };
}
await mkdir(base, { recursive: true });
if (command === "preflight" || command === "prepare") {
  const config = regions[region];
  if (!config)
    throw Error("Choose --region=india|chandigarh|north-india");
  const disk = await statfs(base),
    available = disk.bavail * disk.bsize;
  console.log(
    JSON.stringify({
      freeMemoryGiB: freemem() / 1024 ** 3,
      cpu: cpus().length,
      freeDiskGiB: available / 1024 ** 3,
      region,
    }),
  );
  assertResources(region, freemem(), available);
  if (command === "preflight") process.exit(0);
  if (region === "india" && argumentsMap.activate)
    throw Error("Prepare India first, test it on a separate port with check --region=india, then select the verified version.");
  const version =
      region + "-" + new Date().toISOString().replace(/[^0-9]/g, ""),
    directory = resolve(base, version);
  await mkdir(directory);
  const file = resolve(directory, "region.osm.pbf");
  await download(config.url, file);
  const expected = (await (await fetch(config.checksum)).text()).match(
    /[a-f0-9]{32}/i,
  )?.[0];
  if (!expected) throw Error("Dataset checksum missing");
  const md5 = createHash("md5"),
    sha = createHash("sha256");
  for await (const chunk of createReadStream(file)) {
    md5.update(chunk);
    sha.update(chunk);
  }
  if (md5.digest("hex") !== expected.toLowerCase())
    throw Error("Dataset checksum mismatch");
  const bbox = await bounds(file);
  if (
    bbox.some((v) => !Number.isFinite(v)) ||
    bbox[0] >= bbox[2] ||
    bbox[1] >= bbox[3]
  )
    throw Error("Invalid coverage");
  await run(["pull", image]);
  for (const [program, args] of [
    ["osrm-extract", ["-p", "/opt/car.lua", "/data/region.osm.pbf"]],
    ["osrm-partition", ["/data/region.osrm"]],
    ["osrm-customize", ["/data/region.osrm"]],
  ])
    await run([
      "run",
      "--rm",
      "--cpus",
      "2",
      "--memory",
      config.memory,
      "--mount",
      "type=bind,source=" + directory + ",target=/data",
      image,
      program,
      "--threads",
      "2",
      ...args,
    ]);
  const manifest = {
    version,
    region,
    runtimeMemory: config.runtimeMemory,
    source: config.url,
    downloadedAt: new Date().toISOString(),
    sha256: sha.digest("hex"),
    bbox,
    profile: "driving",
    algorithm: "MLD",
    image,
    license: "OpenStreetMap ODbL",
    coverageNote:
      "Bounding box is metadata, not a guarantee of road connectivity; OSRM validates snapping and routes.",
  };
  await writeFile(
    resolve(directory, "manifest.json"),
    JSON.stringify(manifest, null, 2),
  );
  console.log("Prepared dataset " + version);
  if (argumentsMap.activate) {
    await writeFile(resolve(base, "active.json"), JSON.stringify({ version }));
    console.log(
      "Selected dataset; run start, then check. Previous versions remain available.",
    );
  }
} else if (command === "select") {
  const version = String(argumentsMap.version || "");
  if (!/^[a-z0-9-]+$/.test(version))
    throw Error("Pass --version=<existing-version>");
  const {directory, metadata} = await current(version);
  if (metadata.region === "india") {
    const proof = JSON.parse(await readFile(resolve(directory, "india-readiness.json"), "utf8").catch(() => "null"));
    if (!proof || proof.sha256 !== metadata.sha256 || proof.image !== metadata.image)
      throw Error("India dataset must pass check --region=india --version=<candidate> before selection.");
  }
  await writeFile(resolve(base, "active.json"), JSON.stringify({ version }));
  console.log("Dataset selected; restart routing and check before rollout.");
} else if (command === "start") {
  const { directory, metadata } = await current(argumentsMap.version);
  process.env.OSRM_DATA_DIR = directory;
  process.env.OSRM_MEMORY_LIMIT = metadata.runtimeMemory || "2g";
  await new Promise((accept, reject) => {
    const p = spawn(
      "docker",
      ["compose", ...(argumentsMap.project ? ["-p", String(argumentsMap.project)] : []), "-f", "compose.osrm.yaml", "up", "-d", "osrm"],
      { cwd: root, env: process.env, stdio: "inherit", windowsHide: true },
    );
    p.on("error", reject);
    p.on("exit", (code) =>
      code === 0 ? accept() : reject(Error("OSRM startup failed")),
    );
  });
} else if (command === "check") {
  const { directory, metadata } = await current(argumentsMap.version);
  if (argumentsMap.region === "india" || metadata.region === "india") {
    if (metadata.region !== "india") throw Error("Selected dataset is regional, not complete India. Prepare --region=india first.");
    const checks = await checkIndiaRoutes(process.env.OSRM_BASE_URL || "http://127.0.0.1:5000");
    await writeFile(resolve(directory, "india-readiness.json"), JSON.stringify({sha256:metadata.sha256, image:metadata.image, checkedAt:new Date().toISOString(), checks}, null, 2));
    console.log(JSON.stringify(checks, null, 2));
    process.exit(0);
  }
  const
    west = metadata.bbox[0],
    south = metadata.bbox[1],
    east = metadata.bbox[2],
    north = metadata.bbox[3];
  console.log(
    JSON.stringify({
      version: metadata.version,
      bbox: metadata.bbox,
      profile: metadata.profile,
    }),
  );
  const origin =
      argumentsMap.from || (west + east) / 2 + "," + (south + north) / 2,
    destination =
      argumentsMap.to ||
      (west + east) / 2 + 0.005 + "," + ((south + north) / 2 + 0.005);
  const url = new URL(
    "/route/v1/driving/" + origin + ";" + destination,
    process.env.OSRM_BASE_URL || "http://127.0.0.1:5000",
  );
  url.search =
    "overview=full&geometries=geojson&steps=false&radiuses=1000;1000";
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) }),
    body = await response.json();
  if (body.code !== "Ok" || !body.routes?.[0]?.geometry?.coordinates?.length)
    throw Error("No road route for readiness points in selected coverage");
  console.log(
    JSON.stringify({
      code: body.code,
      distanceMeters: body.routes[0].distance,
      durationSeconds: body.routes[0].duration,
      geometryPoints: body.routes[0].geometry.coordinates.length,
    }),
  );
} else
  console.log(
    "Commands: preflight --region=india; prepare --region=india|chandigarh|north-india; start [--version=<candidate> --project=tpp-routing-candidate]; check [--region=india --version=<candidate>]; select --version=<existing-version>",
  );
