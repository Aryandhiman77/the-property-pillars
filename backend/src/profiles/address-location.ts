import type { Prisma } from "@prisma/client";
import { addressText } from "@the-property-pillar/contracts";
import { syncWorkerListing } from "./worker-listing.js";

/** The worker's default private address supplies the work pin, without a second form. */
export async function syncWorkerAddress(
  tx: Prisma.TransactionClient,
  userId: string,
  tenantId: string,
  preserveProfileText = false,
) {
  const profile = await tx.domainProfile.findFirst({
    where: { userId, role: "BLUE_COLLAR_WORKER", user: { tenantId } },
    include: { workerProfile: true },
  });
  if (!profile?.workerProfile) return;
  const address = await tx.userAddress.findFirst({
    where: { userId, tenantId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  // Existing profiles without a shared address retain their legacy pin until an address is added.
  if (!address) {
    await syncWorkerListing(tx, profile.id);
    return;
  }
  if (!address.pinConfirmed) {await syncWorkerListing(tx,profile.id);return;}
  if(preserveProfileText&&profile.workerProfile.latitude===address.latitude&&profile.workerProfile.longitude===address.longitude){
    await syncWorkerListing(tx,profile.id);
    return;
  }
  const link =
    "https://www.google.com/maps/search/?" +
    new URLSearchParams({
      api: "1",
      query: `${address.latitude},${address.longitude}`,
    });
  // County is discovery metadata. Adding it to an existing GPS address must
  // not change the approved free-text profile content or unlist the worker.
  const text = addressText({...address,county:""}),
    locality = address.addressLine2 || address.city;
  const worker = profile.workerProfile;
  if (
    profile.googleMapsUrl === link &&
    worker.latitude === address.latitude &&
    worker.longitude === address.longitude &&
    worker.workerAddress === text &&
    worker.localityText === locality
  ) {
    await syncWorkerListing(tx,profile.id);
    return;
  }
  await tx.domainProfile.update({
    where: { id: profile.id },
    data: { googleMapsUrl: link, revision: { increment: 1 } },
  });
  await tx.workerProfile.update({
    where: { profileId: profile.id },
    data: {
      latitude: address.latitude,
      longitude: address.longitude,
      workerAddress: text,
      localityText: locality,
    },
  });
  await syncWorkerListing(tx, profile.id);
}
