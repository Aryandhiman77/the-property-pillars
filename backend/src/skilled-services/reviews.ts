import { Prisma } from "@prisma/client";
import type { AuthSessionContext as Session } from "../types/auth.js";
import { prisma as db } from "../database/prisma.js";
import { ApiError } from "../utils/api-error.js";
import { isCustomerRole } from "./security.js";
import { locked, notice } from "./service.js";
export async function qualifyingWorkerService(
  tenantId: string,
  workerId: string,
  requesterId: string,
) {
  return db.skilledWorkerService.findFirst({
    where: {
      tenantId,
      workerId,
      requesterId,
      status: "COMPLETED",
      otpUsedAt: { not: null },
    },
    orderBy: { completedAt: "desc" },
    select: { id: true },
  });
}
export async function submitServiceReview(
  session: Session,
  id: string,
  stars: number,
  body: string,
  title = "",
) {
  if (!isCustomerRole(session.role))
    throw new ApiError(
      403,
      "REVIEW_NOT_ELIGIBLE",
      "This active role cannot review a skilled worker.",
    );
  try {
    return await db.$transaction(async (tx) => {
      const s = await locked(tx, id, session);
      if (
        s.requesterId !== session.userId ||
        s.status !== "COMPLETED" ||
        !s.otpUsedAt
      )
        throw new ApiError(
          403,
          "REVIEW_NOT_ELIGIBLE",
          "Complete the service using the customer OTP before reviewing this worker.",
        );
      const existing = await tx.advertiserReview.findUnique({
        where: {
          tenantId_advertiserId_reviewerId: {
            tenantId: s.tenantId,
            advertiserId: s.workerId,
            reviewerId: session.userId,
          },
        },
      });
      if (existing)
        throw new ApiError(
          409,
          "REVIEW_ALREADY_SUBMITTED",
          "You have already reviewed this worker.",
        );
      const review = await tx.advertiserReview.create({
        data: {
          tenantId: s.tenantId,
          advertiserId: s.workerId,
          reviewerId: session.userId,
          inquiryId: s.id,
          serviceId: s.id,
          stars,
          body,
          title,
        },
      });
      await notice(
        tx,
        s,
        "service:review:submitted",
        [s.workerId],
        false,
        "A customer reviewed your completed service.",
      );
      return {
        id: review.id,
        stars: review.stars,
        body: review.body,
        title: review.title,
      };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      throw new ApiError(
        409,
        "REVIEW_ALREADY_SUBMITTED",
        "You have already reviewed this worker.",
      );
    throw error;
  }
}
