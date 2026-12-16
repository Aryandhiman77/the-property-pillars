/** Referenced public media only. Never copies resumes, protected documents or entire upload folders. */
import {readFile,writeFile,mkdir,realpath} from "node:fs/promises";
import {resolve,dirname,basename,relative,isAbsolute} from "node:path";
import {fileURLToPath} from "node:url";
import {gzipSync,gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {uploadDirectory} from "../src/uploads/images.ts";
import {env} from "../src/config/env.ts";
const data=fileURLToPath(new URL("../data/",import.meta.url));
const roots={PUBLIC:fileURLToPath(new URL("../../frontend/public/",import.meta.url)),UPLOAD:uploadDirectory,PROFILE:resolve(uploadDirectory,"..",basename(uploadDirectory)+"-profile-private")};
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const bundle=JSON.parse(gunzipSync(await readFile(resolve(data,"current-catalogue.json.gz"))).toString());
async function safePath(kind,name){
 if(!Object.hasOwn(roots,kind)||typeof name!=="string"||name.includes("\\")||name.split("/").some(part=>!part||part==="."||part===".."))throw Error("Unsafe asset path");
 const root=resolve(roots[kind]),path=resolve(root,name),rel=relative(root,path);
 if(rel.startsWith("..")||isAbsolute(rel))throw Error("Asset escapes destination");
 async function canonical(input){try{return await realpath(input);}catch(error){if(error.code!=="ENOENT")throw error;const parent=dirname(input);if(parent===input)throw error;return resolve(await canonical(parent),basename(input));}}
 const actualRoot=await canonical(root),actualParent=await canonical(dirname(path)),parentRelative=relative(actualRoot,actualParent);
 if(parentRelative.startsWith("..")||isAbsolute(parentRelative))throw Error("Asset parent escapes destination");
 return path;
}
const target=resolve(data,"current-catalogue.assets.json.gz"),manifestPath=resolve(data,"current-catalogue.assets.manifest.json");
if(process.argv.includes("--export")){
 const requested=new Map(),missing=[];
 const add=(kind,path)=>requested.set(kind+":"+path,{kind,path});
 const walk=value=>{if(typeof value==="string"){
   let path=value;if(/^https?:/.test(path)){try{const url=new URL(path);if(!["localhost","127.0.0.1"].includes(url.hostname))return;path=url.pathname;}catch{return;}}
   if(/^\/api\/v1\/uploads\/[a-f0-9]{64}\.(webp|mp4)$/.test(path)){const name=path.split("/").at(-1);add("UPLOAD",name);add("UPLOAD",name+".json");}
   else if(path.startsWith("/")&&!path.startsWith("/api/")&&/\.(png|jpe?g|webp|svg|gif|mp4)$/i.test(path)){try{add("PUBLIC",decodeURIComponent(path.slice(1)));}catch{}}
 }else if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==="object")Object.values(value).forEach(walk);};
 walk(bundle);
 for(const registration of bundle.registrations)for(const file of registration.files??[])add("PROFILE",file.storageKey);
 const assets=[];
 for(const entry of requested.values()){
   try{const bytes=await readFile(await safePath(entry.kind,entry.path));assets.push({...entry,sha256:hash(bytes),bytes:bytes.toString("base64")});}
   catch(error){if(error.code!=="ENOENT")throw error;missing.push(entry);}
 }
 const zipped=gzipSync(Buffer.from(JSON.stringify({version:1,bundleId:bundle.id,assets})),{level:9});
 await writeFile(target,zipped,{mode:0o600});
 const manifest={bundleId:bundle.id,sha256:hash(zipped),files:assets.length,compressedBytes:zipped.length,missing};
 await writeFile(manifestPath,JSON.stringify(manifest,null,2)+"\n");
 console.log(JSON.stringify({files:assets.length,missing:missing.length,compressedBytes:zipped.length}));
}else{
 const raw=await readFile(target),manifest=JSON.parse(await readFile(manifestPath,"utf8"));
 if(hash(raw)!==manifest.sha256)throw Error("Asset package checksum mismatch");
 const archive=JSON.parse(gunzipSync(raw,{maxOutputLength:512*1024*1024}).toString());
 if(archive.version!==1||archive.bundleId!==bundle.id)throw Error("Assets do not match current catalogue");
 const apply=process.argv.includes("--apply"),summary={apply,created:0,existing:0,conflicts:0};
 for(const asset of archive.assets){
   if(asset.kind==="PUBLIC"&&!/\.(png|jpe?g|webp|svg|gif|mp4)$/i.test(asset.path))throw Error("Unsupported public asset");
   if(asset.kind==="UPLOAD"&&!/^[a-f0-9]{64}\.(webp|mp4)(\.json)?$/.test(asset.path)||asset.kind==="PROFILE"&&!bundle.registrations.some(reg=>(reg.files??[]).some(file=>file.storageKey===asset.path&&file.visibility==="PUBLIC")))throw Error("Unreferenced upload");
   const path=await safePath(asset.kind,asset.path);let bytes=Buffer.from(asset.bytes,"base64");if(hash(bytes)!==asset.sha256)throw Error("Corrupted asset");
   if(asset.kind==="UPLOAD"&&asset.path.endsWith(".json")){const owner=JSON.parse(bytes.toString());bytes=Buffer.from(JSON.stringify({...owner,tenantId:env.PUBLIC_TENANT_ID}));}
   try{if(hash(await readFile(path))!==hash(bytes)){summary.conflicts++;continue;}summary.existing++;}
   catch(error){if(error.code!=="ENOENT")throw error;if(apply){await mkdir(dirname(path),{recursive:true});await writeFile(path,bytes,{flag:"wx"});}summary.created++;}
 }
 console.log(JSON.stringify(summary));if(summary.conflicts)process.exitCode=1;
}
