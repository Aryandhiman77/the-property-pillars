import {Router,type Request} from "express";
import {readFile} from "node:fs/promises";
import {z} from "zod";
import {env} from "../config/env.js";
import {prisma} from "../database/prisma.js";
import {getSessionCookie} from "../helpers/session-cookie.js";
import {replaceBrowserSession} from "../controllers/auth.controller.js";
import {authService} from "../services/auth.service.js";
import {sessionService} from "../services/session.service.js";
import {asyncHandler} from "../utils/async-handler.js";
import {ApiError} from "../utils/api-error.js";
import {parseInput} from "../helpers/parse-input.js";

const roles=["BUYER","BUILDER","DEALER","VENDOR","PROFESSIONAL","WHITE_COLLAR_SEEKER","BLUE_COLLAR_WORKER"] as const;
const labels:Record<string,string>={BUYER:"Buyer",BUILDER:"Builder",DEALER:"Property dealer",VENDOR:"Material vendor",PROFESSIONAL:"Professional",WHITE_COLLAR_SEEKER:"Job seeker",BLUE_COLLAR_WORKER:"Skilled worker"};
const credentials=z.object({accounts:z.array(z.object({role:z.enum(roles),email:z.string().email(),password:z.string().min(1).max(128)}).strict()).length(7)}).strict();
const localAddresses=new Set(["127.0.0.1","::1","::ffff:127.0.0.1"]);
function localHost(value:string){try{return ["localhost","127.0.0.1","[::1]"].includes(new URL("http://"+value).hostname);}catch{return false;}}
export function localAccountSwitchAllowed(req:Request){
  const forwardedHosts=(req.get("x-forwarded-host")||"").split(",").map(value=>value.trim()).filter(Boolean);
  const forwardedAddresses=(req.get("x-forwarded-for")||"").split(",").map(value=>value.trim()).filter(Boolean);
  return env.NODE_ENV==="development"&&env.LOCAL_ACCOUNT_SWITCH_ENABLED&&
    ["localhost","127.0.0.1","[::1]"].includes(new URL(env.DATABASE_URL).hostname)&&
    localAddresses.has(req.socket.remoteAddress||"")&&localHost(req.get("host")||"")&&
    forwardedHosts.every(localHost)&&forwardedAddresses.every(value=>localAddresses.has(value));
}
async function accounts(){
  const parsed=credentials.parse(JSON.parse(await readFile(new URL("../../../tmp/account-switch.local.json",import.meta.url),"utf8")));
  if(new Set(parsed.accounts.map(row=>row.role)).size!==7||new Set(parsed.accounts.map(row=>row.email)).size!==7)throw new Error("Each local switch account must have a unique role and email.");
  return parsed.accounts;
}
const escapeHtml=(value:string)=>value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]!);
export const localAccountSwitch=Router();
localAccountSwitch.use((req,res,next)=>{
  if(!localAccountSwitchAllowed(req)){res.sendStatus(404);return;}
  // Native same-origin form submissions need their origin preserved for CSRF checks.
  res.set({"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});
  next();
});
localAccountSwitch.get("/",asyncHandler(async(_req,res)=>{
  const configured=await accounts();res.clearCookie("tpp_uat_mode",{path:"/"});
  res.type("html").send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Switch account – The Property Pillar</title>
  <style>body{margin:0;background:#f6f8f5;color:#173c47;font:15px/1.5 system-ui,sans-serif}main{max-width:940px;margin:auto;padding:clamp(20px,5vw,60px)}h1{font-size:clamp(28px,5vw,42px);margin:18px 0 8px}a{color:#17616a}p{color:#61757b}ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px;list-style:none;padding:0;margin-top:28px}button{display:flex;flex-direction:column;justify-content:center;gap:7px;width:100%;min-height:110px;padding:20px;text-align:left;background:white;border:1px solid #c9dadd;border-radius:14px;color:#173c47;font:inherit;cursor:pointer;transition:transform .18s,box-shadow .18s}button:hover{transform:translateY(-3px);box-shadow:0 8px 24px #16465314;border-color:#17616a}button:focus-visible{outline:3px solid #b48e43;outline-offset:3px}strong{font-size:18px}small{font-size:13px;overflow-wrap:anywhere}</style>
  <main><a href="">← Back to website</a><h1>Switch account</h1><p>Choose an account to open its dashboard.</p><ul>${configured.map(row=>`<li><form method="post" action="/__uat/access"><button name="role" value="${row.role}"><strong>${labels[row.role]}</strong><small>${escapeHtml(row.email)}</small></button></form></li>`).join("")}</ul></main></html>`);
}));
localAccountSwitch.post("/access",asyncHandler(async(req,res)=>{
  const origin=req.get("origin");
  if(!origin||!env.allowedOrigins.includes(origin)||!localHost(new URL(origin).host))throw new ApiError(403,"UNTRUSTED_ORIGIN","Open the account switcher from the local website.");
  const {role}=parseInput(z.object({role:z.enum(roles)}).strict(),req.body);
  const configured=(await accounts()).find(account=>account.role===role)!;
  const user=await prisma.user.findUnique({where:{email:configured.email},select:{role:true}});
  if(user?.role!==role)throw new ApiError(409,"SWITCH_ACCOUNT_UNAVAILABLE","The configured account role is unavailable.");
  const issued=await authService.signIn({email:configured.email,password:configured.password});
  if(issued.context.role!==role){await sessionService.revokeToken(issued.token);throw new ApiError(409,"SWITCH_ACCOUNT_UNAVAILABLE","The account role changed. Reload the switcher.");}
  await replaceBrowserSession(getSessionCookie(req),res,issued);
  res.clearCookie("tpp_uat_mode",{path:"/"});res.clearCookie("tpp_manual_uat_session",{path:"/"});res.redirect(303,"/dashboard");
}));
