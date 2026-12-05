import { prisma } from "../src/database/prisma.js";

/** Delete only the explicitly named, isolated local fixture tenant. */
export async function removeProjectFixture(tenantId: string) {
  const tenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: tenantId },
  });
  if (!tenant.name.startsWith("Temporary five-step project verification"))
    throw Error("Refusing to remove a non-fixture tenant.");
  const where = { project: { tenantId } };
  await prisma.projectUnit.deleteMany({ where });
  await prisma.projectPlan.deleteMany({ where });
  await prisma.projectDocument.deleteMany({ where });
  await prisma.constructionUpdate.deleteMany({ where });
  await prisma.projectMedia.deleteMany({ where });
  await prisma.projectVideo.deleteMany({ where });
  await prisma.projectAmenity.deleteMany({ where });
  await prisma.projectSpecification.deleteMany({ where });
  await prisma.projectNearbyPlace.deleteMany({ where });
  await prisma.projectPaymentMilestone.deleteMany({
    where: { plan: { project: { tenantId } } },
  });
  await prisma.projectPaymentPlan.deleteMany({ where });
  await prisma.projectConfiguration.deleteMany({ where });
  await prisma.projectTower.deleteMany({ where });
  await prisma.projectPhase.deleteMany({ where });
  await prisma.builderProject.deleteMany({ where: { tenantId } });
  await prisma.workspaceEvent.deleteMany({ where: { tenantId } });
  await prisma.workspaceItem.deleteMany({ where: { tenantId } });
  await prisma.domainProfile.deleteMany({ where: { user: { tenantId } } });
  await prisma.productSpecificationDefinition.deleteMany({
    where: { tenantId },
  });
  await prisma.masterItem.updateMany({
    where: { tenantId },
    data: { parentId: null },
  });
  await prisma.masterItem.deleteMany({ where: { tenantId } });
  await prisma.user.deleteMany({ where: { tenantId } });
  await prisma.tenant.delete({ where: { id: tenantId } });
}
