import { invalid, dates, type Owned, type Tx } from "./service.js";
import { basic, configuration, image, amenity } from "./validation.js";

/** Additional final validation for the simplified form; legacy clients keep
 * their existing contracts and Admin moderation still has the final authority. */
export async function validateWizardSubmission(tx: Tx, project: Owned) {
  dates(project);
  if (
    project.constructionStatus === "COMPLETED"
      ? !project.completed
      : !project.possession
  )
    throw invalid(
      project.constructionStatus === "COMPLETED" ? "completed" : "possession",
      "Enter the date for this construction stage.",
    );
  const validBase = basic.safeParse({
    name: project.name,
    category: project.category,
    projectType: project.projectType,
    constructionStatus: project.constructionStatus,
    contactMethod: project.contactMethod,
    currency: project.currency,
  });
  if (!validBase.success)
    throw invalid(
      validBase.error.issues[0]?.path.join(".") || "project",
      "Choose supported project, construction and enquiry options.",
    );
  if (
    !(project.aboutHtml || project.shortDescription || "")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim()
  )
    throw invalid("description", "Enter a project description.");
  if (!project.priceOnRequest && Number(project.startingPrice) <= 0)
    throw invalid("startingPrice", "Enter a positive project starting price.");
  const [configurations, images, amenities] = await Promise.all([
    tx.projectConfiguration.findMany({
      where: { projectId: project.id, active: true },
      include: {
        category: { select: { code: true } },
        type: { select: { code: true, name: true } },
      },
    }),
    tx.projectMedia.findMany({ where: { projectId: project.id } }),
    tx.projectAmenity.findMany({ where: { projectId: project.id } }),
  ]);
  for (const row of configurations) {
    const { id: _, projectId: __, category, type, ...fields } = row;
    const value = Object.fromEntries(
      Object.entries(fields).map(([key, value]) => [
        key,
        value != null && typeof value === "object" && "toNumber" in value
          ? value.toNumber()
          : value,
      ]),
    );
    const parsed = configuration.safeParse(value);
    if (!parsed.success)
      throw invalid(
        "configurations",
        `Complete the configuration “${row.name}”: ${parsed.error.issues[0]?.message}`,
      );
    if (
      ![
        row.carpetArea,
        row.builtUpArea,
        row.superBuiltUpArea,
        row.plotArea,
      ].some((area) => Number(area) > 0)
    )
      throw invalid(
        "configurations",
        `Enter a positive area for “${row.name}”.`,
      );
    const plotted = /plot|land/i.test(
      category.code + " " + type.code + " " + type.name,
    );
    if (
      plotted
        ? Number(row.plotArea) <= 0
        : ![row.carpetArea, row.builtUpArea, row.superBuiltUpArea].some(
            (area) => Number(area) > 0,
          )
    )
      throw invalid(
        "configurations",
        `Enter the appropriate ${plotted ? "plot" : "built property"} area for “${row.name}”.`,
      );
    if (
      row.priceMode !== "ON_REQUEST" &&
      (!row.currency || Number(row.startingPrice) <= 0)
    )
      throw invalid(
        "configurations",
        `Enter a positive price and currency for “${row.name}”.`,
      );
    if (
      row.priceMode === "RANGE" &&
      (row.maximumPrice == null ||
        Number(row.maximumPrice) < Number(row.startingPrice))
    )
      throw invalid(
        "configurations",
        `Correct the price range for “${row.name}”.`,
      );
  }
  for (const row of images) {
    const { id: _, projectId: __, ...fields } = row;
    if (!image.safeParse(fields).success)
      throw invalid(
        "media",
        "Complete the category and classification for every project image.",
      );
  }
  for (const row of amenities)
    if (
      !amenity.safeParse({ masterId: row.masterId, status: row.status }).success
    )
      throw invalid(
        "amenities",
        "Choose the status of every selected amenity.",
      );
}
