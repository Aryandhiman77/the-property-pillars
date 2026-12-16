import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {spawn, execFileSync} from "node:child_process";
import {existsSync, mkdirSync, readFileSync, writeFileSync, openSync, closeSync, readdirSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {parseEnv} from "node:util";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const runtime=join(root,"tmp","local-redis");
const require=createRequire(join(root,"backend","package.json"));
const {createClient}=require("redis");
const windows=process.platform==="win32";
const version="8.12.2";
const archiveName=`Redis-${version}-Windows-x64-cygwin.zip`;
const digest="964c49e2798e28d72cf5cc52e044f607d3c84f17278365005512307a3130e70d";
const readEnv=file=>existsSync(file)?parseEnv(readFileSync(file,"utf8")):{};
export const localRedisSettings=()=>({...readEnv(join(root,"backend",".env")),...readEnv(join(root,".env")),...process.env});
export const localRedisUrl="redis://127.0.0.1:56379";
function findExecutable(directory) {
  if(!existsSync(directory))return;
  const direct=join(directory,"redis-server.exe");if(existsSync(direct))return direct;
  for(const item of readdirSync(directory,{withFileTypes:true}))if(item.isDirectory()){
    const found=join(directory,item.name,"redis-server.exe");if(existsSync(found))return found;
  }
}
export async function installLocalRedis() {
  if(!windows)throw Error("Install redis-server with your system package manager, or set TPP_REDIS_BIN.");
  mkdirSync(runtime,{recursive:true});const archive=join(runtime,archiveName);
  if(!existsSync(archive)){
    console.log(`Downloading portable Redis ${version} for local development…`);
    const response=await fetch(`https://github.com/redis-windows/redis-windows/releases/download/${version}/${archiveName}`,{signal:AbortSignal.timeout(120000)});
    if(!response.ok)throw Error("Portable Redis download failed.");
    writeFileSync(archive,Buffer.from(await response.arrayBuffer()));
  }
  if(createHash("sha256").update(readFileSync(archive)).digest("hex")!==digest)throw Error("Portable Redis checksum mismatch. The executable was not installed.");
  execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-Command","Expand-Archive -LiteralPath $env:TPP_REDIS_ARCHIVE -DestinationPath $env:TPP_REDIS_DESTINATION -Force"],{windowsHide:true,stdio:"pipe",env:{...process.env,TPP_REDIS_ARCHIVE:archive,TPP_REDIS_DESTINATION:join(runtime,"bin")}});
  const executable=findExecutable(join(runtime,"bin"));if(!executable)throw Error("Portable Redis executable was not found after extraction.");return executable;
}
async function ping(url) {
  const client=createClient({url,socket:{connectTimeout:1000,reconnectStrategy:false},disableOfflineQueue:true});client.on("error",()=>{});
  try{await client.connect();return await client.ping()==="PONG";}catch{return false;}finally{if(client.isOpen)client.destroy();}
}
function quote(value){return '"'+String(value).replaceAll('\\','\\\\').replaceAll('"','\\"')+'"';}
export async function ensureLocalRedis(settings=localRedisSettings()) {
  const url=settings.REDIS_URL||localRedisUrl,endpoint=new URL(url);
  // Never start, replace, or reconfigure a remote/shared service.
  if(!["127.0.0.1","localhost","[::1]"].includes(endpoint.hostname))return;
  if(endpoint.protocol!=="redis:")throw Error("Local Redis startup requires a redis:// loopback endpoint.");
  if(await ping(url)){console.log("Local tracking cache is ready.");return;}
  let executable=settings.TPP_REDIS_BIN;
  if(executable&&existsSync(join(executable,windows?"redis-server.exe":"redis-server")))executable=join(executable,windows?"redis-server.exe":"redis-server");
  executable ||= windows?findExecutable(join(runtime,"bin")):"redis-server";
  if(!executable)executable=await installLocalRedis();
  mkdirSync(runtime,{recursive:true});
  const port=Number(endpoint.port||6379);if(!Number.isInteger(port)||port<1||port>65535)throw Error("Invalid local Redis port.");
  if(endpoint.username&&decodeURIComponent(endpoint.username)!=="default")throw Error("Local Redis startup supports the default Redis user only.");
  const lines=["bind 127.0.0.1",`port ${port}`,"protected-mode yes",'save ""',"appendonly no","maxmemory 128mb","maxmemory-policy noeviction","daemonize no",'logfile "redis.log"','dir "."'];
  if(endpoint.password)lines.push("requirepass "+quote(decodeURIComponent(endpoint.password)));
  writeFileSync(join(runtime,"redis.conf"),lines.join("\n")+"\n",{mode:0o600});
  const log=openSync(join(runtime,"launcher.log"),"a");
  const child=spawn(executable,["redis.conf"],{cwd:runtime,windowsHide:true,detached:true,stdio:["ignore",log,log]});closeSync(log);
  let failure;child.once("error",error=>{failure=error});child.unref();
  for(let attempt=0;attempt<40;attempt++){
    if(failure)throw Error("Could not launch local Redis. Check TPP_REDIS_BIN and tmp/local-redis/launcher.log.");
    if(await ping(url)){
      writeFileSync(join(runtime,"runtime.json"),JSON.stringify({pid:child.pid,port,executable}));
      console.log(`Local tracking cache ready on 127.0.0.1:${port}.`);return;
    }
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  throw Error("Local Redis did not become ready. Check tmp/local-redis/redis.log.");
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{if(process.argv[2]==="setup")await installLocalRedis();else await ensureLocalRedis();}
  catch(error){console.error(error.message);process.exitCode=1;}
}
