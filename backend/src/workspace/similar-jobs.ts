import {Prisma} from "@prisma/client";
import {workspacePrisma} from "./db.js";

/** Rank the complete public candidate set before limiting, including across cities. */
export async function similarJobs(tenantId:string,id:string,db:Prisma.TransactionClient=workspacePrisma) {
  const scope:Prisma.WorkspaceItemWhereInput={tenantId,collection:"JOBS",status:"PUBLISHED",publicAt:{not:null},OR:[{ownerId:null},{owner:{status:"ACTIVE"}}]};
  const source=await db.workspaceItem.findFirst({where:{...scope,id}});
  if(!source)return null;
  const data=(source.data??{}) as Record<string,unknown>;
  const text=(key:string)=>typeof data[key]==="string"?(data[key] as string).trim().toLowerCase():"";
  const skills=Array.isArray(data.skills)?data.skills.filter((value):value is string=>typeof value==="string").map(value=>value.toLowerCase()).slice(0,50):[];
  const words=[...new Set(source.title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word=>word.length>3))].slice(0,8);
  const today=new Date().toISOString().slice(0,10);
  const ranked=await db.$queryRaw<{id:string}[]>`
    SELECT w.id FROM "WorkspaceItem" w
    WHERE w."tenantId"=${tenantId} AND w.collection='JOBS' AND w.status='PUBLISHED' AND w."publicAt" IS NOT NULL AND w.id<>${id}
      AND (w."ownerId" IS NULL OR EXISTS(SELECT 1 FROM "User" u WHERE u.id=w."ownerId" AND u."tenantId"=w."tenantId" AND u.status='ACTIVE'))
      AND coalesce(w.data->>'applicationDeadline','9999-12-31')>=${today}
    ORDER BY (
      CASE WHEN ${text("jobType")}<>'' AND lower(w.data->>'jobType')=${text("jobType")} THEN 12 ELSE 0 END
      + ${words.length?Prisma.sql`(${Prisma.join(words.map(word=>Prisma.sql`CASE WHEN strpos(lower(w.title),${word})>0 THEN 3 ELSE 0 END`)," + ")})`:Prisma.sql`0`}
      + ${skills.length?Prisma.sql`3*(SELECT count(*)::int FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(w.data->'skills')='array' THEN w.data->'skills' ELSE '[]'::jsonb END) AS skills(value) WHERE lower(skills.value) IN (${Prisma.join(skills)}))`:Prisma.sql`0`}
      + CASE WHEN ${text("city")}<>'' AND lower(w.data->>'city')=${text("city")} THEN 5 ELSE 0 END
      + CASE WHEN ${text("employmentType")}<>'' AND lower(w.data->>'employmentType')=${text("employmentType")} THEN 2 ELSE 0 END
      + CASE WHEN ${text("workMode")}<>'' AND lower(w.data->>'workMode')=${text("workMode")} THEN 1 ELSE 0 END
    ) DESC,w."publicAt" DESC,w.id ASC LIMIT 20`;
  const rows=await db.workspaceItem.findMany({where:{...scope,id:{in:ranked.map(item=>item.id)}}});
  const byId=new Map(rows.map(item=>[item.id,item]));
  return ranked.flatMap(item=>byId.has(item.id)?[byId.get(item.id)!]:[]);
}
