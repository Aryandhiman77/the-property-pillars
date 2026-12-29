import {Prisma} from "@prisma/client";
/** Public reads share this gate; owner/Admin editing remains separate. */
export function publicProjectWhere(tenantId:string):Prisma.BuilderProjectWhereInput{
 return {tenantId,moderation:"APPROVED",publication:"PUBLISHED",workspace:{tenantId,collection:"BUILDER_PROJECTS",status:"PUBLISHED",publicAt:{not:null},tenant:{isDemo:false},owner:{status:"ACTIVE"}},builderProfile:{profile:{role:"BUILDER",verification:"VERIFIED",user:{tenantId,role:"BUILDER",status:"ACTIVE"}}}};
}
export function publicProjectSql(tenantId:string,id:Prisma.Sql):Prisma.Sql{
 return Prisma.sql`EXISTS (SELECT 1 FROM "BuilderProject" p JOIN "WorkspaceItem" w ON w.id=p.id AND w."tenantId"=p."tenantId" JOIN "Tenant" t ON t.id=w."tenantId" JOIN "User" owner ON owner.id=w."ownerId" JOIN "BuilderProfile" b ON b."profileId"=p."builderProfileId" JOIN "DomainProfile" dp ON dp.id=b."profileId" JOIN "User" u ON u.id=dp."userId" WHERE p.id=${id} AND p."tenantId"=${tenantId} AND p.moderation='APPROVED' AND p.publication='PUBLISHED' AND w.collection='BUILDER_PROJECTS' AND w.status='PUBLISHED' AND w."publicAt" IS NOT NULL AND NOT t."isDemo" AND owner.status='ACTIVE' AND dp.role='BUILDER' AND dp.verification='VERIFIED' AND u."tenantId"=${tenantId} AND u.role='BUILDER' AND u.status='ACTIVE')`;
}
export function publicProjectListingWhere(tenantId:string):Prisma.PropertyWhereInput{
 return {tenantId,moderationState:"APPROVED",publicationState:"PUBLISHED",availability:"AVAILABLE",workspace:{tenantId,collection:"PROPERTIES",status:"PUBLISHED",publicAt:{not:null},owner:{status:"ACTIVE"}}};
}
