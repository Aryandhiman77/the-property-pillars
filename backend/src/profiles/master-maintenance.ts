import {Prisma, type MasterItem} from "@prisma/client";
import {prisma} from "../database/prisma.js";
import {ApiError} from "../utils/api-error.js";

// Identifiers come exclusively from the generated Prisma schema, never request input.
const quote = (value:string) => '"' + value.replaceAll('"','""') + '"';
const references = Prisma.dmmf.datamodel.models.flatMap(model =>
  model.name === "MasterItemChange" ? [] : model.fields.flatMap(field =>
    field.kind === "object" && field.type === "MasterItem" && field.relationFromFields?.length === 1
      ? [{table:model.dbName??model.name, field:model.fields.find(candidate=>candidate.name===field.relationFromFields![0])!.dbName??field.relationFromFields[0]!, label:model.name+"."+field.name}]
      : []));

export async function masterDependencies(entry:MasterItem, db:Prisma.TransactionClient=prisma) {
  const rows = await db.$queryRawUnsafe<{label:string;count:bigint}[]>(references.map(ref=>
    `SELECT '${ref.label}'::text AS label, count(*) AS count FROM ${quote(ref.table)} WHERE ${quote(ref.field)}=$1`
  ).join(" UNION ALL "),entry.id);
  const descendants = await db.$queryRaw<{total:bigint;active:bigint}[]>`
    WITH RECURSIVE tree AS (
      SELECT id, active, ARRAY[id] AS path FROM "MasterItem" WHERE "parentId"=${entry.id} AND "tenantId"=${entry.tenantId}
      UNION ALL SELECT m.id,m.active,t.path||m.id FROM "MasterItem" m JOIN tree t ON m."parentId"=t.id
        WHERE m."tenantId"=${entry.tenantId} AND NOT m.id=ANY(t.path)
    ) SELECT count(*) AS total,count(*) FILTER (WHERE active) AS active FROM tree`;
  // Legacy envelopes can contain IDs, codes or labels without a relational FK.
  // These are candidates for review, not proof of equivalent classifications.
  const legacy = await db.$queryRaw<{count:bigint}[]>`
    SELECT count(*) AS count FROM "WorkspaceItem" WHERE "tenantId"=${entry.tenantId}
      AND jsonb_path_exists(data, '$.** ? (@ == $id || @ == $code || @ == $name)',
        jsonb_build_object('id',${entry.id}::text,'code',${entry.code}::text,'name',${entry.name}::text))`;
  return {references:rows.filter(row=>row.count>0n).map(row=>({label:row.label,count:Number(row.count)})),
    descendants:Number(descendants[0]!.total),activeDescendants:Number(descendants[0]!.active),legacyCandidates:Number(legacy[0]!.count)};
}

export function masterSnapshot(row:MasterItem):Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify({id:row.id,kind:row.kind,code:row.code,parentId:row.parentId,name:row.name,
    active:row.active,sortOrder:row.sortOrder,imageUrl:row.imageUrl,catalogue:row.catalogue,updatedAt:row.updatedAt}));
}

export async function recordMasterChange(db:Prisma.TransactionClient,actorId:string,before:MasterItem|null,after:MasterItem) {
  await db.masterItemChange.create({data:{tenantId:after.tenantId,masterId:after.id,actorId,
    action:!before?"CREATED":before.active!==after.active?after.active?"ACTIVATED":"DEACTIVATED":"EDITED",
    before:before?masterSnapshot(before):Prisma.DbNull,after:masterSnapshot(after)}});
}

export async function updateMasterEntry(db:Prisma.TransactionClient, entry:MasterItem, actorId:string,
  data:Prisma.MasterItemUpdateManyMutationInput, options:{expectedUpdatedAt?:string;acknowledgeDependencies?:boolean}={}) {
  // Compare and lock the read version even for older clients that omit the optional token.
  const locked=await db.$queryRaw<{updatedAt:Date}[]>`SELECT "updatedAt" FROM "MasterItem" WHERE id=${entry.id} AND "tenantId"=${entry.tenantId} FOR UPDATE`;
  if(!locked[0] || locked[0].updatedAt.getTime()!==entry.updatedAt.getTime() ||
    options.expectedUpdatedAt && new Date(options.expectedUpdatedAt).getTime()!==entry.updatedAt.getTime())
    throw new ApiError(409,"MASTER_CHANGED","This entry changed since it was opened. Reload it before saving.");
  if(data.active===true && entry.parentId){
    const ancestors=await db.$queryRaw<{active:boolean}[]>`WITH RECURSIVE parents AS (
      SELECT id,"parentId",active,ARRAY[id] AS path FROM "MasterItem" WHERE id=${entry.parentId} AND "tenantId"=${entry.tenantId}
      UNION ALL SELECT m.id,m."parentId",m.active,p.path||m.id FROM "MasterItem" m JOIN parents p ON m.id=p."parentId"
        WHERE m."tenantId"=${entry.tenantId} AND NOT m.id=ANY(p.path)
    ) SELECT active FROM parents`;
    if(!ancestors.length||ancestors.some(parent=>!parent.active))throw new ApiError(409,"INACTIVE_PARENT","Activate the parent entries before activating this entry.");
  }
  if(entry.active && data.active===false){
    const dependencies=await masterDependencies(entry,db);
    if(!options.acknowledgeDependencies && (dependencies.references.length||dependencies.descendants||dependencies.legacyCandidates))
      throw new ApiError(409,"MASTER_DEPENDENCIES","Review and acknowledge the references before deactivating this entry. Existing records will be retained.");
  }
  // Explicit monotonic timestamp prevents identical millisecond writes bypassing revision checks.
  await db.masterItem.updateMany({where:{id:entry.id,tenantId:entry.tenantId},data:{...data,updatedAt:new Date(Math.max(Date.now(),entry.updatedAt.getTime()+1))}});
  const after=await db.masterItem.findUniqueOrThrow({where:{id:entry.id}});
  await recordMasterChange(db,actorId,entry,after);
  return after;
}
