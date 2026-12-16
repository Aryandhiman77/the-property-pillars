import { randomUUID } from "node:crypto";
import { type Prisma } from "@prisma/client";
import {
  normalizeContactPhone,
  type WorkerContactSource,
} from "@the-property-pillar/contracts";
import type { AuthSessionContext } from "../types/auth.js";
import { ApiError } from "../utils/api-error.js";
import { digest } from "./security.js";
import { contactInteraction, notice } from "./service.js";

/** A phone reveal records a contact lead, not a confirmed visit or a fabricated address. */
export async function createPhoneEnquiry(
  tx: Prisma.TransactionClient,
  session: AuthSessionContext,
  workerId: string,
  source: WorkerContactSource,
  key: string,
) {
  const [profile, listing, customer] = await Promise.all([
    tx.domainProfile.findFirst({
      where: {
        userId: workerId,
        role: "BLUE_COLLAR_WORKER",
        verification: { not: "SUSPENDED" },
        user: {
          tenantId: session.tenantId,
          status: "ACTIVE",
          role: "BLUE_COLLAR_WORKER",
        },
      },
      include: {
        workerProfile: true,
        choices: { where: { field: "trade" }, include: { master: true } },
      },
    }),
    tx.workspaceItem.findFirst({
      where: {
        tenantId: session.tenantId,
        ownerId: workerId,
        collection: "WORKER_PROFILES",
        status: { in: ["AVAILABLE", "BUSY"] },
        publicAt: { not: null },
      },
      select: { id: true },
    }),
    tx.user.findFirstOrThrow({
      where: { id: session.userId, tenantId: session.tenantId },
      select: { fullName: true, phone: true, phoneVerifiedAt: true },
    }),
  ]);
  if (!profile?.workerProfile || !listing)
    throw new ApiError(
      404,
      "WORKER_UNAVAILABLE",
      "This worker is unavailable.",
    );
  const phone = normalizeContactPhone(customer.phone ?? "");
  if (!phone || !customer.phoneVerifiedAt)
    throw new ApiError(
      422,
      "PROFILE_PHONE_REQUIRED",
      "Verify your mobile number to view the worker’s number.",
    );
  const id = randomUUID(),
    reference =
      "SWS-" +
      new Date().toISOString().slice(0, 10).replaceAll("-", "") +
      "-" +
      randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase(),
    category = profile.choices[0]?.master.name ?? "Skilled worker",
    title = "Contact about " + category;
  await tx.workspaceItem.create({
    data: {
      id,
      tenantId: session.tenantId,
      ownerId: session.userId,
      targetUserId: workerId,
      parentId: listing.id,
      collection: "SERVICE_INQUIRIES",
      title,
      description:
        "The customer viewed your phone number. Service address and work details have not been confirmed.",
      status: "PENDING",
      data: {
        source: "SKILLED_SERVICE",
        serviceReference: reference,
        workerProfileId: listing.id,
      },
    },
  });
  const service = await tx.skilledWorkerService.create({
    data: {
      id,
      tenantId: session.tenantId,
      reference,
      requesterId: session.userId,
      workerId,
      workerProfileId: profile.id,
      mode: "NORMAL",
      workType: title,
      category,
      destinationAddress: "",
      city: "",
      locality: "",
      contactName: customer.fullName,
      contactPhone: phone,
      travelSnapshot: profile.workerProfile.travel === true,
      serviceKey: digest("contact"),
      idempotencyKey: key,
      contentHash: digest(JSON.stringify({ workerId, source, key })),
      contactWorkflow: true,
      contactOnly: true,
      contactSource: source,
    },
  });
  await contactInteraction(tx, service, session.userId, source, key);
  await tx.workspaceEvent.create({
    data: {
      tenantId: session.tenantId,
      itemId: id,
      actorId: session.userId,
      action: "SKILLED_SERVICE_STATUS",
      toStatus: "PENDING",
    },
  });
  await notice(
    tx,
    service,
    "service:request:created",
    [workerId],
    true,
    `${customer.fullName} viewed your mobile number. Work details and a service address are awaiting confirmation.`,
  );
  return { id, duplicate: false };
}
