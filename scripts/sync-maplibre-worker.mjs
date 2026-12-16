import { createRequire } from "node:module";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  requireFromWeb = createRequire(resolve(root, "frontend/package.json"));
let metadataPath;
try {
  metadataPath = requireFromWeb.resolve("maplibre-gl/package.json");
} catch (error) {
  if (process.argv.includes("--if-installed") && error?.code === "MODULE_NOT_FOUND") {
    console.log("Frontend map SDK is not installed; skipping its worker asset.");
    process.exit(0);
  }
  throw error;
}
const { version } = JSON.parse(await readFile(metadataPath, "utf8"));
if (typeof version !== "string" || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version))
  throw new Error("Invalid MapLibre worker version");
const directory = resolve(root, "frontend/public/maplibre-worker", version),
  target = resolve(directory, "worker.mjs"),
  source = await readFile(requireFromWeb.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs"));
await mkdir(directory, { recursive: true });
const previous = await readFile(target).catch(() => undefined);
if (!previous?.equals(source)) await writeFile(target, source);
console.log("Map worker ready (MapLibre " + version + ").");
