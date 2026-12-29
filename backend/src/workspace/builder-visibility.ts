import type {Prisma} from "@prisma/client";
import {publicProjectWhere} from "../projects/public-visibility.js";

/** A private draft never makes an account public. Public projects and verified
 * business profiles are valid directory entries even without a property ad. */
export function publicBuilderWhere(tenantId: string): Prisma.UserWhereInput {
  const published = {tenantId, status: "PUBLISHED", publicAt: {not: null}} as const;
  return {tenantId, role: "BUILDER", status: "ACTIVE",
    NOT: {domainProfiles: {some: {role: "BUILDER", verification: {in: ["SUSPENDED", "REJECTED"]}}}},
    OR: [
      {ownedItems: {some: {...published, collection: "PROPERTIES"}}},
      {ownedItems: {some: {...published, collection: "BUILDER_PROJECTS", builderProject: publicProjectWhere(tenantId)}}},
      {domainProfiles: {some: {role: "BUILDER", OR: [
        {verification: "VERIFIED"},
        {builderProfile: {projects: {some: publicProjectWhere(tenantId)}}},
      ]}}},
    ],
  };
}
