import {
  normalizeContactPhone,
  type WorkerContactSource,
} from "@the-property-pillar/contracts";
import { prisma as db } from "../database/prisma.js";
import type { AuthSessionContext as Session } from "../types/auth.js";
import { ApiError } from "../utils/api-error.js";
import {
  contactInteraction,
  createService,
  type createServiceSchema,
  serviceSnapshot,
} from "./service.js";
import { isCustomerRole, unresolvedStatuses } from "./security.js";

import {createPhoneEnquiry} from "./phone-enquiry.js";
import type {fixSchema} from "./security.js";
import type { z } from "zod";

/** Shared by every Hire, Call and Show Number entry point. */
export async function workerContact(
  session: Session,
  workerId: string,
  source: WorkerContactSource,
  key: string,
  request?: z.infer<typeof createServiceSchema>,
  profile?:{deviceLocation?:z.infer<typeof fixSchema>},
  phoneOnly=false,
) {
  if(profile&&session.role!=="BUYER")throw new ApiError(403,"PROFILE_REQUEST_FORBIDDEN","This action is available for buyer accounts.");
  if (!isCustomerRole(session.role) || workerId === session.userId)
    throw new ApiError(
      403,
      "SERVICE_ROLE_FORBIDDEN",
      "This active account cannot request a skilled worker service.",
    );
  const phone =
    source !== "HIRE" ? await workerPhone(session, workerId) : undefined;
  // The full creation routine repeats the same worker lock and unresolved check.
  let result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "profileId" FROM "WorkerProfile" WHERE "profileId" IN (SELECT id FROM "DomainProfile" WHERE "userId"=${workerId} AND role='BLUE_COLLAR_WORKER') FOR UPDATE`;
    const existing = await tx.skilledWorkerService.findFirst({
      where: {
        tenantId: session.tenantId,
        requesterId: session.userId,
        workerId,
        status: { in: unresolvedStatuses },
      },
      orderBy: [
        { acceptedAt: { sort: "desc", nulls: "last" } },
        { createdAt: "desc" },
      ],
    });
    if (!existing) return phoneOnly && source!=="HIRE" ? createPhoneEnquiry(tx,session,workerId,source,key) : null;
    if(existing.contactOnly&&request)return null;
    await contactInteraction(tx, existing, session.userId, source, key);
    return { id: existing.id, duplicate: true };
  });
  if (!result) {
    if(profile&&!request)throw new ApiError(422,"SERVICE_CONFIRMATION_REQUIRED","Choose a saved address and describe the work before sending a hire request.");
    if (!request)
      throw new ApiError(
        422,
        "SERVICE_CONFIRMATION_REQUIRED",
        "Confirm your service location and details before contacting this worker.",
      );
    result = await createService(session, {
      ...request,
      workerId,
      contactSource: source,
      idempotencyKey: key,
    });
  }
  return {
    service: await serviceSnapshot(session, result.id),
    ...(phone ? { phone } : {}),
    reused: result.duplicate,
  };
}
async function workerPhone(session: Session, workerId: string) {
  const listing = await db.workspaceItem.findFirst({
    where: {
      tenantId: session.tenantId,
      ownerId: workerId,
      collection: "WORKER_PROFILES",
      publicAt: { not: null },
      status: { in: ["AVAILABLE", "BUSY"] },
      owner: { status: "ACTIVE", role: "BLUE_COLLAR_WORKER" },
    },
    select: {
      data: true,
      owner: {
        select: {
          phone: true,
          domainProfiles: {
            where: {
              role: "BLUE_COLLAR_WORKER",
              verification: { not: "SUSPENDED" },
            },
            select: { verification: true },
          },
        },
      },
    },
  });
  const data = listing?.data as { publicContactConsent?: boolean } | undefined;
  if (
    !listing ||
    data?.publicContactConsent === false ||
    !(
      data?.publicContactConsent === true ||
      listing.owner?.domainProfiles.some(
        (profile) => profile.verification === "VERIFIED",
      )
    )
  )
    throw new ApiError(
      403,
      "CONTACT_PRIVATE",
      "This worker has not shared phone access. Open your service enquiry instead.",
    );
  const phone = normalizeContactPhone(listing.owner?.phone ?? "");
  if (!phone)
    throw new ApiError(
      404,
      "CONTACT_UNAVAILABLE",
      "A phone number is not available. Open your service enquiry instead.",
    );
  return phone;
}
