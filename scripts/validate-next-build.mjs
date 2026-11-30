import {readFile,stat} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

/** BUILD_ID alone can exist even after a failed prerender. Check the runtime manifests too. */
export async function validateNextBuild(directory) {
  const id=(await readFile(resolve(directory,"BUILD_ID"),"utf8")).trim();
  if(!id)throw Error("Empty Next.js BUILD_ID");
  for(const name of ["prerender-manifest.json","routes-manifest.json","build-manifest.json","required-server-files.json","server/pages-manifest.json","server/app-paths-manifest.json"]){
    const value=JSON.parse(await readFile(resolve(directory,name),"utf8"));
    if(!value||typeof value!=="object")throw Error("Invalid Next.js manifest: "+name);
  }
  if(!(await stat(resolve(directory,"static"))).isDirectory())throw Error("Missing Next.js static assets");
  return id;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const directory=process.argv[2];
  if(!directory)throw Error("Pass the completed Next.js build directory.");
  await validateNextBuild(resolve(directory));
  console.log("Validated complete Next.js build: "+directory);
}

