import type {Prisma} from "@prisma/client";

export function publicDealerWhere(tenantId: string): Prisma.UserWhereInput {
  return {tenantId, role: "DEALER", status: "ACTIVE",
    NOT: [
      {domainProfiles: {some: {role: "DEALER", verification: {in: ["SUSPENDED", "REJECTED"]}}}},
      {ownedItems: {some: {tenantId, collection: "DEALER_PROFILES", status: {in: ["SUSPENDED", "REJECTED", "ARCHIVED"]}}}},
    ],
    OR: [
      {ownedItems: {some: {tenantId, collection: "PROPERTIES", status: "PUBLISHED", publicAt: {not: null}}}},
      {domainProfiles: {some: {role: "DEALER", verification: "VERIFIED"}}},
      {ownedItems: {some: {tenantId, collection: "DEALER_PROFILES", status: "VERIFIED", publicAt: {not: null}}}},
    ],
  };
}
