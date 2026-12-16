import {Router,type Request} from "express";
import rateLimit from "express-rate-limit";
import {z} from "zod";
import {env} from "../config/env.js";
import {readAdminEnvironment} from "../config/load-environment.js";
import {prisma} from "../database/prisma.js";
import {sendSuccess} from "../helpers/api-response.js";
import {getSessionCookie} from "../helpers/session-cookie.js";
import {replaceBrowserSession} from "../controllers/auth.controller.js";
import {authService} from "../services/auth.service.js";
import {sessionService} from "../services/session.service.js";
import {parseInput} from "../helpers/parse-input.js";
import {ApiError} from "../utils/api-error.js";
import {asyncHandler} from "../utils/async-handler.js";
import {logger} from "../utils/logger.js";
import {adminSwitchCookie as cookie,adminSwitchCookieOptions as cookieOptions} from "../helpers/admin-switch-cookie.js";

const lifetime=20*60*1000;
const configured=z.array(z.object({email:z.string().email(),role:z.enum(["BUYER","BUILDER","DEALER","VENDOR","PROFESSIONAL","WHITE_COLLAR_SEEKER","BLUE_COLLAR_WORKER"])}).strict()).max(7);
function allowed(){try{return configured.parse(JSON.parse(env.ADMIN_ACCOUNT_SWITCH_ACCOUNTS));}catch{throw new ApiError(503,"SWITCH_UNAVAILABLE","Account switching is not configured.");}}
async function administrator(req:Request){
 const token=req.cookies?.[cookie],session=typeof token==="string"?await sessionService.resolve(token):null;
 if(!session||session.role!=="ADMIN"||session.tenantId!==env.PUBLIC_TENANT_ID)throw new ApiError(401,"ADMIN_UNLOCK_REQUIRED","Enter the administrator password to unlock account switching.");
 const row=await prisma.session.findUnique({where:{id:session.sessionId},select:{createdAt:true}});
 if(!row||Date.now()-row.createdAt.getTime()>=lifetime){await sessionService.revokeToken(token);throw new ApiError(401,"ADMIN_UNLOCK_EXPIRED","Administrator access expired. Enter the password again.");}
 return session;
}
async function accounts(adminId:string){
 const choices=allowed(),users=await prisma.user.findMany({where:{tenantId:env.PUBLIC_TENANT_ID,status:"ACTIVE",OR:[{id:adminId,role:"ADMIN"},...choices.map(row=>({email:row.email,role:row.role}))]},select:{id:true,fullName:true,email:true,role:true}});
 return users.sort((a,b)=>a.role==="ADMIN"?-1:b.role==="ADMIN"?1:0);
}
export const adminAccountSwitch=Router();
adminAccountSwitch.get("/status",(_req,res)=>sendSuccess(res,{enabled:env.ADMIN_ACCOUNT_SWITCH_ENABLED}));
adminAccountSwitch.use((_req,_res,next)=>env.ADMIN_ACCOUNT_SWITCH_ENABLED?next():next(new ApiError(404,"NOT_FOUND","Not found.")));
adminAccountSwitch.post("/unlock",rateLimit({windowMs:15*60*1000,limit:5,skipSuccessfulRequests:true,standardHeaders:"draft-8",legacyHeaders:false}),asyncHandler(async(req,res)=>{
 const body=parseInput(z.object({password:z.string().min(1).max(1024),identifier:z.string().trim().max(254).optional()}).strict(),req.body);
 const config=readAdminEnvironment();let identifier=body.identifier||config.ADMIN_USERNAME||config.ADMIN_EMAIL;
 if(!identifier){const existing=await prisma.user.findMany({where:{tenantId:env.PUBLIC_TENANT_ID,role:"ADMIN",status:"ACTIVE",passwordHash:{not:null}},select:{email:true,managedAdmin:{select:{username:true}}},take:2});if(existing.length===1)identifier=existing[0]!.managedAdmin?.username||existing[0]!.email||undefined;}
 if(!identifier)throw new ApiError(503,"ADMIN_NOT_CONFIGURED","Administrator sign-in is not configured.");
 const login=await authService.signIn({email:identifier,password:body.password},true);
 if(login.context.tenantId!==env.PUBLIC_TENANT_ID){await sessionService.revokeToken(login.token);throw new ApiError(403,"ADMIN_REQUIRED","Administrator access is required.");}
 const user=await prisma.user.findUniqueOrThrow({where:{id:login.context.userId},select:{passwordHash:true}});
 const previous=req.cookies?.[cookie];if(typeof previous==="string")await sessionService.revokeToken(previous);
 const grant=await sessionService.issue({userId:login.context.userId,tenantId:login.context.tenantId,role:"ADMIN",passwordHash:user.passwordHash!,lifetimeMs:lifetime});
 res.cookie(cookie,grant.token,{...cookieOptions,maxAge:lifetime});
 await replaceBrowserSession(getSessionCookie(req),res,login);
 logger.info("Administrator unlocked account switching",{administratorId:login.context.userId});
 sendSuccess(res,{accounts:await accounts(login.context.userId),expiresInSeconds:lifetime/1000});
}));
adminAccountSwitch.get("/accounts",asyncHandler(async(req,res)=>{const admin=await administrator(req);sendSuccess(res,{accounts:await accounts(admin.userId)});}));
adminAccountSwitch.post("/select",asyncHandler(async(req,res)=>{
 const admin=await administrator(req),{accountId}=parseInput(z.object({accountId:z.string().min(1).max(120)}).strict(),req.body);
 const target=(await accounts(admin.userId)).find(row=>row.id===accountId);
 if(!target)throw new ApiError(403,"ACCOUNT_NOT_ALLOWED","This account is not available in the switcher.");
 const issued=await sessionService.issue({userId:target.id,tenantId:admin.tenantId,role:target.role,adminSwitch:{adminId:admin.userId,sessionId:admin.sessionId}});
 await replaceBrowserSession(getSessionCookie(req),res,issued);
 logger.info("Administrator switched account",{administratorId:admin.userId,targetId:target.id,role:target.role});
 sendSuccess(res,authService.toPublicSession(issued.context));
}));
adminAccountSwitch.post("/lock",asyncHandler(async(req,res)=>{const token=req.cookies?.[cookie];if(typeof token==="string")await sessionService.revokeToken(token);res.clearCookie(cookie,cookieOptions);sendSuccess(res,{locked:true});}));
