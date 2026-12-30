import type { Prisma } from "@prisma/client";
import { ApiError } from "../utils/api-error.js";

export async function requireVerifiedContact(db: Pick<Prisma.TransactionClient, "user">, tenantId: string, userId: string | null, action: "list" | "hire") {
  const account = userId && await db.user.findFirst({
    where: { id: userId, tenantId },
    select: { email: true, emailVerifiedAt: true, phone: true, phoneVerifiedAt: true, role: true },
  });
  if (action === "hire" && account && account.role !== "BUYER") return;
  if (!account || !account.phone || !account.phoneVerifiedAt)
    throw new ApiError(403, "VERIFIED_PHONE_REQUIRED", action === "hire"
      ? "The buyer must verify their mobile number in My profile before booking a skilled worker."
      : "Verify the listing owner's mobile number in My profile before posting.");
  if (action === "hire" && (!account.email || !account.emailVerifiedAt))
    throw new ApiError(403, "VERIFIED_EMAIL_REQUIRED", "The buyer must verify their email in My profile before booking a skilled worker.");
}
