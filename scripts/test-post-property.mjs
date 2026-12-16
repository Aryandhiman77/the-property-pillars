import {createRequire} from "node:module";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const require=createRequire(new URL("../backend/package.json",import.meta.url));
const esbuild=createRequire(require.resolve("tsx/package.json"))("esbuild");
const file=fileURLToPath(new URL("../backend/tmp/post-property-critical.test.mjs",import.meta.url));
await esbuild.build({entryPoints:[fileURLToPath(new URL("../frontend/tests/post-property-critical.ts",import.meta.url))],outfile:file,bundle:true,platform:"node",format:"esm",packages:"external",conditions:["import"]});
const result=spawnSync(process.execPath,["--test",file],{stdio:"inherit",cwd:fileURLToPath(new URL("../backend/",import.meta.url))});
process.exitCode=result.status??1;

