import {catalogueMetadataInput,readCatalogueMetadata,isCatalogueKind} from "./catalogue-metadata.js";
import {masterDependencies,recordMasterChange,updateMasterEntry} from "./master-maintenance.js";
import {projectCatalogueRow,assertCatalogueAliases,catalogueRows} from "./catalogue.js";
import { createHash } from "node:crypto";
import { seedSpecifications } from "../materials/specifications.js";
import {recruitmentCategories} from "@the-property-pillar/contracts";
import {canAttachImage} from "../uploads/images.js";
import {supplyBrands} from "./vendor-supplies.js";
import {assertDistinctMaterialCategory} from "../materials/category-maintenance.js";
import {isMaterialCategoryImage,materialCategoryImage,recommendedProfessionalServices,recommendedWorkerTrades} from "@the-property-pillar/contracts";
import { all } from "country-codes-list";
import { Prisma } from "@prisma/client";
import { Router, type Router as ExpressRouter } from "express";
import { z } from "zod";
import {
  AREA_UNITS,
  masterKinds,
  materialCategories,
  searchMaterialCategories,
  materialUnits,
  parentKind,
  propertyAmenities,
  propertyTypesByCategory,
  propertyTypeKey,
  type MasterKind,
} from "@the-property-pillar/contracts";
import { prisma } from "../database/prisma.js";
import {
  requireSession,
  requireRole,
} from "../middleware/session.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";
import { ApiError } from "../utils/api-error.js";
import { sendSuccess } from "../helpers/api-response.js";
import { parseInput } from "../helpers/parse-input.js";
import {
  catalogRegions,
  catalogRegionCities,
  getDeliveryCityCentre,
  searchSuggestionCities,
} from "../locations/delivery-cities.js";

export const masterCode = (name: string) =>
  name
    .trim()
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/_$/, "");
export function masterSeed(
  tenantId: string,
  kind: MasterKind,
  code: string,
  name: string,
  parentId?: string,
) {
  const id = createHash("sha256")
    .update(JSON.stringify([tenantId, kind, code]))
    .digest("hex");
  return { id, tenantId, kind, code, name, parentId, sortOrder: 0, ...(kind==="MATERIAL_CATEGORY"?{imageUrl:materialCategoryImage(code,name)}:{}) };
}
const defaults: Partial<Record<MasterKind, string[]>> = {
  PROFESSIONAL_CATEGORY: [
    "Architect",
    "Civil Engineer",
    "Structural Engineer",
    "Interior Designer",
    "Contractor",
    "Property Lawyer",
    "Vastu Consultant",
    "Document Writer",
    "Surveyor",
    "Fabrication Specialist",
    "Pest Control",
    "Other",
  ],
  TRADE: [
    "Mason",
    "Plumber",
    "Electrician",
    "Carpenter",
    "Painter",
    "Welder",
    "Helper",
    "Tile Installer",
    "POP / Gypsum Worker",
    "Fabricator",
    "AC / HVAC Technician",
    "Equipment Operator",
    "Bricklayer",
    "Concrete Worker",
    "Rebar / Bar Bending Worker",
    "Shuttering Carpenter",
    "Scaffolder",
    "Stone Mason",
    "Marble / Granite Installer",
    "Flooring Installer",
    "Paver / Interlocking Tile Installer",
    "Terrazzo / Mosaic Worker",
    "Plastering Worker",
    "Drywall Installer",
    "False Ceiling Installer",
    "Wallpaper Installer",
    "Waterproofing Worker",
    "Roofer",
    "Sheet Metal Worker",
    "Aluminium Fabricator",
    "UPVC Door / Window Installer",
    "Glass Installer / Glazier",
    "Steel Erector",
    "Stainless Steel Fabricator",
    "Wood Polisher",
    "Furniture Assembler",
    "Modular Kitchen Installer",
    "Locksmith",
    "Pipe Fitter",
    "Drainage / Sewer Technician",
    "Borewell / Pump Technician",
    "Water Tank Installer",
    "Sanitary Fittings Installer",
    "Firefighting System Installer",
    "Solar Panel Installer",
    "Inverter / Battery Technician",
    "CCTV / Security System Installer",
    "Network / Data Cabling Technician",
    "Lift / Elevator Technician",
    "Refrigeration Technician",
    "Appliance Repair Technician",
    "Ducting / Ventilation Worker",
    "Insulation Installer",
    "Road Construction Worker",
    "Asphalt Worker",
    "Excavator / JCB Operator",
    "Crane Operator",
    "Forklift Operator",
    "Concrete Pump Operator",
    "Concrete Mixer Operator",
    "Demolition Worker",
    "Construction Helper",
    "Site Supervisor / Foreman",
    "Landscaping Worker",
    "Gardener",
    "Irrigation Installer",
    "Pest Control Technician",
    "Deep Cleaning Worker",
    "Septic Tank / Drain Cleaning Worker",
    "Swimming Pool Maintenance Technician",
    "Signage Installer",
    "Welding / Fabrication Helper",
    "Other",
  ],
  JOB_CATEGORY: [
    "Engineering",
    "Architecture",
    "Real Estate Sales",
    "Construction Management",
    "Legal",
    "Administration",
    "Other",
  ],
  SKILL: [
    "AutoCAD",
    "Estimating",
    "Site Supervision",
    "Project Management",
    "Real Estate Sales",
    "Surveying",
    "BIM",
  ],
  QUALIFICATION: [
    "Secondary School",
    "Diploma",
    "Bachelor's Degree",
    "Master's Degree",
    "Doctorate",
    "Trade Certificate",
    "Higher Secondary School (10+2)",
    "ITI Certificate",
    "Diploma in Civil Engineering",
    "Diploma in Architecture",
    "Diploma in Interior Design",
    "Diploma in Electrical Engineering",
    "Diploma in Mechanical Engineering",
    "Diploma in Construction Management",
    "Diploma in Land Surveying",
    "Diploma in Vastu Shastra",
    "Bachelor of Architecture (B.Arch)",
    "Bachelor of Planning (B.Plan)",
    "Bachelor of Design (B.Des)",
    "B.E. / B.Tech in Civil Engineering",
    "B.E. / B.Tech in Structural Engineering",
    "B.E. / B.Tech in Electrical Engineering",
    "B.E. / B.Tech in Mechanical Engineering",
    "B.E. / B.Tech in Environmental Engineering",
    "Bachelor of Interior Design",
    "Bachelor of Science (B.Sc)",
    "Bachelor of Commerce (B.Com)",
    "Bachelor of Business Administration (BBA)",
    "Bachelor of Laws (LL.B)",
    "Master of Architecture (M.Arch)",
    "Master of Planning (M.Plan)",
    "Master of Design (M.Des)",
    "M.E. / M.Tech in Civil Engineering",
    "M.E. / M.Tech in Structural Engineering",
    "M.E. / M.Tech in Environmental Engineering",
    "Master of Interior Design",
    "Master of Science (M.Sc)",
    "Master of Business Administration (MBA)",
    "Master of Laws (LL.M)",
    "Postgraduate Diploma in Construction Management",
    "Postgraduate Diploma in Project Management",
    "Postgraduate Diploma in Real Estate Management",
    "Postgraduate Diploma in Urban Planning",
    "Ph.D. in Architecture",
    "Ph.D. in Civil Engineering",
    "Ph.D. in Urban Planning",
    "Professional Certificate in AutoCAD",
    "Professional Certificate in BIM / Revit",
    "Professional Certificate in Quantity Surveying",
    "Professional Certificate in Interior Design",
    "Project Management Professional (PMP)",
    "LEED Accredited Professional",
    "IGBC Accredited Professional",
    "Other",
  ],
  BRAND: [...supplyBrands],
  AREA_UNIT: [...AREA_UNITS],
};
// New rows use parent-qualified codes. Existing options, including retired options, keep their IDs.
const materialProductTypes: Record<string, readonly string[]> = {
  CEMENT: ["OPC cement", "PPC cement", "Portland slag cement", "White cement"],
  SAND: ["River sand", "Manufactured sand", "Plastering sand"],
  AGGREGATE: ["Crushed stone", "Gravel", "Recycled concrete aggregate"],
  READY_MIX_CONCRETE: ["Standard ready-mix concrete", "Self-compacting concrete", "Fibre-reinforced concrete"],
  PRECAST_PRODUCTS: ["Precast slabs", "Precast panels", "Concrete pipes"],
  FLY_ASH: ["Fly ash", "Ground granulated blast-furnace slag", "Silica fume"],
  LIME: ["Quicklime", "Hydrated lime"],
  PLASTERS_MORTARS: ["Ready-mix plaster", "Masonry mortar", "Block jointing mortar"],
  BRICKS: ["Clay bricks", "Fly ash bricks"],
  BLOCKS: ["AAC blocks", "Concrete blocks"],
  BRICKS_BLOCKS: ["Clay bricks", "Fly ash bricks", "AAC blocks", "Concrete blocks"],
  PAVERS_KERBSTONES: ["Interlocking pavers", "Permeable pavers", "Kerbstones"],
  TMT_STEEL: ["TMT bars", "TMT coils"],
  STRUCTURAL_STEEL: ["Beams", "Channels", "Angles"],
  STEEL_PIPES: ["Seamless pipes", "Welded pipes", "Hollow structural sections"],
  METAL_SHEETS: ["Metal sheets", "Metal plates", "Metal coils"],
  BITUMEN: ["Paving bitumen", "Bitumen emulsion", "Modified bitumen"],
  GEOTEXTILES: ["Woven geotextiles", "Nonwoven geotextiles", "Geogrids"],
  FENCING_GATES_RAILINGS: ["Chain-link fencing", "Gates", "Railings"],
  PAINT: ["Interior paint", "Exterior paint", "Primer"],
  PAINTS: ["Interior Paint", "Exterior Paint", "Primer", "Wood Coating"],
  WALL_PUTTY: ["Wall putty", "Cement primer", "Acrylic primer"],
  ADHESIVES: ["Tile adhesive", "Joint sealant", "Tile grout"],
  WATERPROOFING: ["Waterproof membranes", "Cementitious coatings", "Liquid membranes"],
  CONSTRUCTION_CHEMICALS: ["Concrete admixtures", "Curing compounds", "Repair mortar"],
  TILES: ["Floor Tiles", "Wall Tiles", "Outdoor Tiles", "Parking Tiles"],
  MARBLE: ["Marble slabs", "Marble tiles"],
  GRANITE: ["Granite slabs", "Granite tiles"],
  NATURAL_STONE: ["Sandstone", "Limestone", "Slate"],
  WOOD_VINYL_FLOORING: ["Engineered wood flooring", "Laminate flooring", "Vinyl flooring"],
  TIMBER: ["Sawn timber", "Engineered timber"],
  PLYWOOD_BOARDS: ["Plywood", "MDF boards", "Particle boards"],
  LAMINATES_VENEERS: ["Decorative laminates", "Wood veneers"],
  DOORS: ["Flush doors", "Panel doors"],
  WINDOWS: ["Casement windows", "Sliding windows"],
  DOORS_WINDOWS: ["Doors", "Windows", "Door frames", "Window frames"],
  GLASS: ["Toughened glass", "Laminated glass", "Insulated glass units"],
  CLADDING_PANELS: ["Composite cladding", "Wall panels"],
  FALSE_CEILINGS: ["Ceiling tiles", "Suspension grids"],
  GYPSUM_DRYWALL: ["Gypsum boards", "Drywall framing"],
  ROOFING: ["Roof sheets", "Roof tiles", "Roof shingles"],
  INSULATION: ["Mineral wool", "Acoustic panels", "Rigid foam boards"],
  PLUMBING: ["Pipes", "Fittings", "Valves", "Pumps"],
  PUMPS: ["Submersible pumps", "Booster pumps"],
  WATER_TANKS: ["Overhead tanks", "Underground tanks"],
  SANITARYWARE: ["Wash basins", "Water closets", "Urinals"],
  KITCHEN_ESSENTIALS: ["Kitchen sinks", "Sink mixers", "Sink fittings"],
  ELECTRICAL: ["Wires", "Switches", "Distribution boards"],
  ELECTRICALS: ["Wires", "Switches", "Lighting", "Distribution Boards"],
  LIGHTING: ["Indoor luminaires", "Outdoor luminaires", "Emergency lighting"],
  SOLAR_PRODUCTS: ["Solar panels", "Solar inverters", "Solar water heaters"],
  HVAC_VENTILATION: ["Ducting", "Air diffusers", "Ventilation fans"],
  HARDWARE: ["Door handles", "Hinges", "Locks"],
  TOOLS_FASTENERS: ["Hand tools", "Power tools", "Fasteners"],
  SAFETY_EQUIPMENT: ["Safety helmets", "Safety harnesses", "Safety nets"],
  FABRICATION_MATERIALS: ["Welding consumables", "Fabrication sections"],
};

async function addMaterialProductTypes(tx: Prisma.TransactionClient, tenantId: string) {
  const parents = await tx.masterItem.findMany({where:{tenantId, kind:"MATERIAL_CATEGORY"}, select:{id:true, code:true}});
  const existing = await tx.masterItem.findMany({where:{tenantId, kind:"MATERIAL_SUBCATEGORY"}, select:{parentId:true, name:true}});
  const names = new Set(existing.map(row => row.parentId + ":" + masterCode(row.name)));
  const additions = parents.flatMap(parent => (materialProductTypes[parent.code] ?? []).flatMap(name => {
    const code = masterCode(name);
    return names.has(parent.id + ":" + code) ? [] : [masterSeed(tenantId, "MATERIAL_SUBCATEGORY", parent.code + "_" + code, name, parent.id)];
  }));
  if (additions.length) await tx.masterItem.createMany({data:additions, skipDuplicates:true});
}

export async function ensureCatalog(tenantId: string) {
  const {masterCatalogVersion} = await prisma.tenant.findUniqueOrThrow({where:{id:tenantId}, select:{masterCatalogVersion:true}});
  if (masterCatalogVersion >= 11) return;
  if (masterCatalogVersion === 10) {
    await prisma.$transaction(async tx => {
      const claim = await tx.tenant.updateMany({where:{id:tenantId, masterCatalogVersion:10}, data:{masterCatalogVersion:11}});
      if (claim.count) await addMaterialProductTypes(tx, tenantId);
    });
    return;
  }
  const rows: (ReturnType<typeof masterSeed>&{active?:boolean})[] = [];
  function add(
    kind: MasterKind,
    name: string,
    code = masterCode(name),
    parentId?: string,
  ) {
    const row = masterSeed(tenantId, kind, code, name, parentId);
    rows.push(row);
    return row.id;
  }
  const regions = new Intl.DisplayNames(["en"], { type: "region" });
  for (const { countryCode } of all())
    add("COUNTRY", regions.of(countryCode) ?? countryCode, countryCode);
  for (const [kind, values] of Object.entries(defaults))
    for (const name of values) add(kind as MasterKind, name);
  for(const service of recommendedProfessionalServices)if(!rows.some(row=>row.kind==="PROFESSIONAL_CATEGORY"&&row.code===service.code))rows.push({...masterSeed(tenantId,"PROFESSIONAL_CATEGORY",service.code,service.name),active:false});
  for(const trade of recommendedWorkerTrades)if(!rows.some(row=>row.kind==="TRADE"&&row.code===trade.code))rows.push(masterSeed(tenantId,"TRADE",trade.code,trade.name));
  for(const category of recruitmentCategories)if(!rows.some(row=>row.kind==="JOB_CATEGORY"&&row.code===category.code))rows.push(masterSeed(tenantId,"JOB_CATEGORY",category.code,category.name));
  for (const [category, types] of Object.entries(propertyTypesByCategory)) {
    const parent = add(
      "PROPERTY_CATEGORY",
      category === "PLOT_LAND"
        ? "Plot / Land"
        : category[0] + category.slice(1).toLowerCase(),
      category,
    );
    for (const name of types)
      add("PROPERTY_TYPE", name, propertyTypeKey(name), parent);
  }
  const shared=add("PROPERTY_CATEGORY", "PG / Shared", "PG_SHARED");
  for(const name of ["Private room","Shared room","Student housing"])add("PROPERTY_TYPE",name,masterCode(name),shared);
  for(const category of rows.filter(r=>r.kind==="PROPERTY_CATEGORY"))add("PROPERTY_TYPE","Other","OTHER_"+category.code,category.id);
  for (const [code, name] of Object.entries(propertyAmenities))
    add("AMENITY", name, code);
  for (const entry of materialCategories)
    add("MATERIAL_CATEGORY", entry.label, entry.value);

  for (const entry of materialUnits) add("MATERIAL_UNIT", entry.label, entry.value);

  for (const [kind, parent, children] of [
    ["MATERIAL_SUBCATEGORY", "Cement", ["OPC cement", "PPC cement"]],
    ["MATERIAL_SUBCATEGORY", "Tiles", ["Floor Tiles", "Wall Tiles", "Outdoor Tiles", "Parking Tiles"]],
    ["MATERIAL_SUBCATEGORY", "Electricals", ["Wires", "Switches", "Lighting", "Distribution Boards"]],
    ["MATERIAL_SUBCATEGORY", "Plumbing", ["Pipes", "Fittings", "Valves", "Pumps"]],
    ["MATERIAL_SUBCATEGORY", "Paints", ["Interior Paint", "Exterior Paint", "Primer", "Wood Coating"]],
    [
      "PROFESSIONAL_SUBCATEGORY",
      "Architect",
      ["Residential architecture", "Commercial architecture"],
    ],
  ] as const) {
    const parentId = rows.find(
      (r) =>
        r.kind === parentKind[kind] &&
        r.name.toLowerCase() === parent.toLowerCase(),
    )!.id;
    for (const child of children) add(kind, child, masterCode(child), parentId);
  }
  await prisma.$transaction(async (tx) => {
    const claim = await tx.tenant.updateMany({
      where: { id: tenantId, masterCatalogVersion: {lt:10} },
      data: { masterCatalogVersion: 11 },
    });
    if (claim.count) {
      await tx.masterItem.createMany({ data: rows, skipDuplicates: true });
      await tx.masterItem.updateMany({where:{tenantId,kind:"PROPERTY_TYPE",code:{in:["APARTMENT","FLAT"]}},data:{name:"Apartment / Flat"}});
      await seedSpecifications(tx, tenantId);
      await addMaterialProductTypes(tx, tenantId);
    }
  },{timeout:60_000,maxWait:10_000});
}
export function activeMasters(kind: MasterKind): Prisma.MasterItemWhereInput {
  const parent = parentKind[kind];
  return { active: true, ...(parent ? { parent: activeMasters(parent) } : {}) };
}

// Materialize only the geographic subset requested; local GeoNames IDs stay stable across imports.
async function preparePlaces(
  tenantId: string,
  kind: MasterKind,
  parentId: string | undefined,
  q: string,
) {
  if (!["STATE", "CITY", "LOCALITY"].includes(kind)) return;
  const parent = parentId
    ? await prisma.masterItem.findFirst({
        where: { tenantId, id: parentId, kind: parentKind[kind] },
      })
    : null;
  if (parentId && !parent) return;
  const countries = await prisma.masterItem.findMany({
    where: { tenantId, kind: "COUNTRY" },
    select: { id: true, code: true },
  });
  const countryIds = new Map(countries.map((c) => [c.code, c.id]));
  function state(country: string, region: string) {
    return masterSeed(
      tenantId,
      "STATE",
      country + "-" + masterCode(region),
      region,
      countryIds.get(country),
    );
  }
  if (kind === "STATE" && (parent || q.length >= 2)) {
    const states = (parent ? [parent] : countries).flatMap((c) =>
      catalogRegions(c.code)
        .filter(
          (name) => parent || name.toLowerCase().includes(q.toLowerCase()),
        )
        .map((name) => state(c.code, name)),
    );
    if (states.length)
      await prisma.masterItem.createMany({
        data: states,
        skipDuplicates: true,
      });
  } else if (kind === "CITY") {
    const country = parent
      ? countries.find((c) => c.id === parent.parentId)?.code
      : undefined;
    const region =
      country && parent
        ? catalogRegions(country).find(
            (name) => country + "-" + masterCode(name) === parent.code,
          )
        : undefined;
    const matched = country
      ? catalogRegionCities(country, region ?? parent!.name)
      : searchSuggestionCities(q, undefined);
    const states = matched
      .filter((c) => countryIds.has(c.countryCode))
      .map((c) => state(c.countryCode, c.region || c.name));
    const cities = matched
      .filter((c) => countryIds.has(c.countryCode))
      .map((c) => ({
        ...masterSeed(
          tenantId,
          "CITY",
          c.id,
          c.name,
          state(c.countryCode, c.region || c.name).id,
        ),
        ...getDeliveryCityCentre(c.id),
      }));
    if (states.length)
      await prisma.$transaction([
        prisma.masterItem.createMany({ data: states, skipDuplicates: true }),
        prisma.masterItem.createMany({ data: cities, skipDuplicates: true }),
      ]);
  } else if (kind === "LOCALITY" && parent) {
    const areas = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT DISTINCT data->>'locality' AS name FROM "WorkspaceItem" WHERE "tenantId"=${tenantId} AND data->>'placeCityId'=${parent.code} AND length(data->>'locality') BETWEEN 1 AND 120 AND "publicAt" IS NOT NULL AND status='PUBLISHED' LIMIT 250`;
    if (areas.length)
      await prisma.masterItem.createMany({
        data: areas.map(({ name }) =>
          masterSeed(
            tenantId,
            kind,
            parent.code + "-" + masterCode(name),
            name,
            parent.id,
          ),
        ),
        skipDuplicates: true,
      });
  }
}
const create = z
  .object({
    kind: z.enum(masterKinds),
    active:z.boolean().optional(),
    catalogue:catalogueMetadataInput.optional(),
    name: z.string().trim().min(1).max(120),
    code: z
      .string()
      .trim()
      .regex(/^[\w-]+$/)
      .max(120),
    parentId: z.string().max(100).optional(),
    sortOrder: z.number().int().nonnegative().max(100000).default(0),
    imageUrl:z.string().refine(value=>/^\/api\/v1\/uploads\/[a-f0-9]{64}\.webp$/.test(value)||isMaterialCategoryImage(value),"Upload a category image before saving.").nullish(),
  })
  .strict();
const edit = z
  .object({
    expectedUpdatedAt:z.string().datetime().optional(),
    acknowledgeDependencies:z.boolean().optional(),
    catalogue:catalogueMetadataInput.optional(),
    name: create.shape.name.optional(),
    sortOrder: create.shape.sortOrder.optional(),
    active: z.boolean().optional(),
    imageUrl:create.shape.imageUrl,
  })
  .strict();
export const mastersRouter: ExpressRouter = Router();
mastersRouter.use(requireSession);
mastersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const tenantId = req.session!.tenantId;
    const {
      kind,
      parentId,
      parentIds,
      q,
      all: include,
      cursor,
      status,
    } = parseInput(
      z.object({
        kind: z.enum(masterKinds),
        parentId: z.string().max(100).optional(),
        parentIds: z
          .string()
          .max(6500)
          .transform((v) => v.split(",").filter(Boolean))
          .optional(),
        q: z.string().trim().max(120).default(""),
        all: z.literal("1").optional(),
        cursor: z.string().max(100).optional(),
        status:z.enum(["ACTIVE","INACTIVE"]).optional(),
      }),
      req.query,
    );
    await ensureCatalog(tenantId);
    if (parentIds?.length) {
      for (const id of new Set(parentIds.slice(0, 100)))
        await preparePlaces(tenantId, kind, id, q);
    } else await preparePlaces(tenantId, kind, parentId, q);
    if(isCatalogueKind(kind)){
      let entries=await catalogueRows(tenantId,[kind],{includeInactive:Boolean(include&&req.session!.role==="ADMIN"),parentIds:parentIds??(parentId?[parentId]:undefined)});
      if(status)entries=entries.filter(row=>row.active===(status==="ACTIVE"));
      if(!(include&&req.session!.role==="ADMIN")&&kind==="PROPERTY_TYPE")entries=entries.filter(row=>row.code!=="FLAT");
      const term=q.toLocaleLowerCase("en");if(term)entries=entries.filter(row=>[row.name,row.code,...row.aliases].some(value=>value.toLocaleLowerCase("en").includes(term)));
      const start=cursor?entries.findIndex(row=>row.id===cursor)+1:0;
      sendSuccess(res,{items:entries.slice(start,start+50),next:entries.length>start+50?entries[start+49]!.id:null});return;
    }
    const data = await prisma.masterItem.findMany({
      where: {
        tenantId,
        kind,
        parentId: parentIds ? { in: parentIds } : parentId,
        ...(include && req.session!.role === "ADMIN"
          ? {}
          : activeMasters(kind)),
        ...(include&&req.session!.role==="ADMIN"&&status?{active:status==="ACTIVE"}:{}),
        OR:[{name:{contains:q,mode:"insensitive"}},{code:{contains:q,mode:"insensitive"}}],
      },
      select: {
        id: true,
        name: true,
        kind: true,
        code: true,
        parentId: true,
        active: true,
        sortOrder: true,
        latitude: true,
        longitude: true,
        imageUrl:true,catalogue:true,createdAt:true,updatedAt:true,
        parent: { select: { name: true } },
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
      take: 51,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    sendSuccess(res, {
      items: data.slice(0, 50).map(row=>({...row,...projectCatalogueRow(row)})),
      next: data.length > 50 ? data[49]!.id : null,
    });
  }),
);
mastersRouter.get("/:id/review",requireRole("ADMIN"),asyncHandler(async(req,res)=>{
  const entry=await prisma.masterItem.findFirst({where:{id:String(req.params.id),tenantId:req.session!.tenantId}});
  if(!entry)throw new ApiError(404,"NOT_FOUND","Master entry not found.");
  const {cursor}=parseInput(z.object({cursor:z.string().max(100).optional()}),req.query);
  const history=await prisma.masterItemChange.findMany({where:{tenantId:entry.tenantId,masterId:entry.id},
    orderBy:[{createdAt:"desc"},{id:"desc"}],take:21,...(cursor?{cursor:{id:cursor},skip:1}:{}),
    select:{id:true,action:true,before:true,after:true,createdAt:true,actor:{select:{fullName:true}}}});
  sendSuccess(res,{dependencies:await masterDependencies(entry),history:history.slice(0,20),next:history.length>20?history[19]!.id:null,updatedAt:entry.updatedAt});
}));
mastersRouter.post(
  "/",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const tenantId = req.session!.tenantId;
    await ensureCatalog(tenantId);
    const body = parseInput(create, req.body);
    if(body.catalogue&&!isCatalogueKind(body.kind))throw new ApiError(422,"INVALID_CATALOGUE_KIND","This dictionary is an attribute, not a category.");
    await assertCatalogueAliases(tenantId,body.kind,body.code,body.name,body.catalogue??{},body.parentId);
    if(body.kind==="MATERIAL_CATEGORY")await assertDistinctMaterialCategory(prisma,tenantId,body.code,body.name);
    if(body.imageUrl&&(body.kind!=="MATERIAL_CATEGORY"||!isMaterialCategoryImage(body.imageUrl)&&!await canAttachImage(body.imageUrl,req.session!,"materialCategories:imageUrl")))throw new ApiError(422,"CATEGORY_IMAGE_INVALID","Upload an image using this category form.",{imageUrl:["Upload a category image using this form."]});
    if(body.kind==="MATERIAL_CATEGORY"&&body.code.length>100)throw new ApiError(422,"INVALID_CODE","Material category codes must be at most 100 characters.",{code:["Use at most 100 characters."]});
    const parent = parentKind[body.kind];
    if (
      parent
        ? !body.parentId ||
          !(await prisma.masterItem.findFirst({
            where: {
              id: body.parentId,
              tenantId,
              kind: parent,
              ...activeMasters(parent),
            },
          }))
        : body.parentId
    )
      throw new ApiError(
        422,
        "INVALID_PARENT",
        "Choose an active parent of the correct type.",
        { parentId: ["Choose a valid parent."] },
      );
    const row = await prisma.$transaction(async tx=>{
      const created=await tx.masterItem.create({ data: { ...body, active:body.active??!["PROFESSIONAL_CATEGORY","PROFESSIONAL_SUBCATEGORY"].includes(body.kind),tenantId,catalogue:(body.catalogue??{}) as Prisma.InputJsonValue } });
      await recordMasterChange(tx,req.session!.userId,null,created);
      return created;
    })
      .catch((e) => {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        )
          throw new ApiError(
            409,
            "DUPLICATE_CODE",
            "This code already exists.",
            { code: ["Choose a unique code."] },
          );
        throw e;
      });
    sendSuccess(res, row, 201);
  }),
);
mastersRouter.patch(
  "/:id",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const {expectedUpdatedAt,acknowledgeDependencies,...data} = parseInput(edit, req.body);
    const entry=await prisma.masterItem.findFirst({where:{id:String(req.params.id),tenantId:req.session!.tenantId}});
    if(!entry)throw new ApiError(404,"NOT_FOUND","Master entry not found.");
    if(data.catalogue&&!isCatalogueKind(entry.kind))throw new ApiError(422,"INVALID_CATALOGUE_KIND","This dictionary is an attribute, not a category.");
    if(isCatalogueKind(entry.kind)&&(data.name!==undefined||data.catalogue!==undefined)){
      const metadata=data.catalogue??readCatalogueMetadata(entry.catalogue);
      if(data.name&&data.name!==entry.name)metadata.aliases=[...new Set([...(metadata.aliases??[]),entry.name])];
      const prior=readCatalogueMetadata(entry.catalogue);
      if(data.name&&data.name!==entry.name||metadata.aliases?.some(alias=>!prior.aliases?.includes(alias)))await assertCatalogueAliases(entry.tenantId,entry.kind,entry.code,data.name??entry.name,metadata,entry.parentId,entry.id);
      data.catalogue=metadata;
    }
    if(data.imageUrl!==undefined){
      const previous=await prisma.masterItem.findFirst({where:{id:String(req.params.id),tenantId:req.session!.tenantId},select:{kind:true,imageUrl:true}});
      if(!previous)throw new ApiError(404,"NOT_FOUND","Master entry not found.");
      if(previous.kind!=="MATERIAL_CATEGORY"||data.imageUrl&&data.imageUrl!==previous.imageUrl&&!isMaterialCategoryImage(data.imageUrl)&&!await canAttachImage(data.imageUrl,req.session!,"materialCategories:imageUrl"))throw new ApiError(422,"CATEGORY_IMAGE_INVALID","Upload an image using this category form.",{imageUrl:["Upload a category image using this form."]});
    }
    if(data.name!==undefined||data.active===true){
      const current=await prisma.masterItem.findFirst({where:{id:String(req.params.id),tenantId:req.session!.tenantId},select:{kind:true,code:true,name:true,active:true}});
      if(current?.kind==="MATERIAL_CATEGORY"&&(data.active??current.active))await assertDistinctMaterialCategory(prisma,req.session!.tenantId,current.code,data.name??current.name,String(req.params.id));
    }
    const after=await prisma.$transaction(tx=>updateMasterEntry(tx,entry,req.session!.userId,
      {...data,...(data.catalogue?{catalogue:data.catalogue as Prisma.InputJsonValue}:{})},
      {expectedUpdatedAt,acknowledgeDependencies}),{timeout:15000});
    sendSuccess(res, { updated: true,updatedAt:after.updatedAt });
  }),
);
