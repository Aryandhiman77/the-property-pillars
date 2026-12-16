/** Provision only the explicitly configured role test accounts; never changes existing credentials or roles. */
import {randomBytes} from "node:crypto";
import {prisma} from "../src/database/prisma.ts";
import {env} from "../src/config/env.ts";
import {hashPassword} from "../src/utils/password.ts";
import {z} from "zod";
const schema=z.array(z.object({email:z.string().email(),role:z.enum(["BUYER","BUILDER","DEALER","VENDOR","PROFESSIONAL","WHITE_COLLAR_SEEKER","BLUE_COLLAR_WORKER"])}).strict()).max(7);
try{
 if(!env.ADMIN_ACCOUNT_SWITCH_ENABLED)throw Error("Administrator account switching is disabled");
 const configured=schema.parse(JSON.parse(env.ADMIN_ACCOUNT_SWITCH_ACCOUNTS)),apply=process.argv.includes("--apply"),report={apply,created:0,existing:0,conflicts:[]};
 await prisma.tenant.findUniqueOrThrow({where:{id:env.PUBLIC_TENANT_ID}});
 for(const row of configured){
  const current=await prisma.user.findUnique({where:{email:row.email},select:{id:true,role:true,tenantId:true,status:true}});
  if(current){if(current.tenantId!==env.PUBLIC_TENANT_ID||current.role!==row.role||current.status!=="ACTIVE")report.conflicts.push({role:row.role,reason:"Existing account role, tenant or status differs"});else report.existing++;continue;}
  if(apply)await prisma.user.create({data:{tenantId:env.PUBLIC_TENANT_ID,email:row.email,role:row.role,fullName:row.role.toLowerCase().replaceAll("_"," ")+" test account",passwordHash:await hashPassword(randomBytes(48).toString("base64url"))}});
  report.created++;
 }
 console.log(JSON.stringify({...report,administratorAccounts:await prisma.user.count({where:{tenantId:env.PUBLIC_TENANT_ID,role:"ADMIN",status:"ACTIVE",passwordHash:{not:null}}})}));if(report.conflicts.length)process.exitCode=1;
}finally{await prisma.$disconnect();}
