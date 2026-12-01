import {createRequire} from "node:module";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const require=createRequire(new URL("../apps/api/package.json",import.meta.url));
const esbuild=createRequire(require.resolve("tsx/package.json"))("esbuild");
const file=fileURLToPath(new URL("../apps/api/tmp/post-property-critical.test.mjs",import.meta.url));
await esbuild.build({entryPoints:[fileURLToPath(new URL("../apps/web/tests/post-property-critical.ts",import.meta.url))],outfile:file,bundle:true,platform:"node",format:"esm",packages:"external",conditions:["import"]});
const result=spawnSync(process.execPath,["--test",file],{stdio:"inherit",cwd:fileURLToPath(new URL("../apps/api/",import.meta.url))});
process.exitCode=result.status??1;

