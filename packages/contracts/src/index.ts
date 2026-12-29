export const USER_ROLES = [
  "BUYER",
  "OWNER",
  "DEALER",
  "BUILDER",
  "VENDOR",
  "PROFESSIONAL",
  "WHITE_COLLAR_SEEKER",
  "BLUE_COLLAR_WORKER",
  "ADMIN",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

/** Roles allowed to apply for and save jobs using their existing account. */
export const jobApplicantRoles = USER_ROLES.filter((role) => role !== "BLUE_COLLAR_WORKER");
export function canApplyForJobs(role: string | null | undefined): boolean {
  return jobApplicantRoles.some((allowed) => allowed === role);
}

export const jobPosterRoles = ["DEALER", "BUILDER", "VENDOR", "PROFESSIONAL", "ADMIN"] as const;
export const jobPublicationStatuses = ["DRAFT", "PUBLISHED", "PAUSED", "CLOSED", "ARCHIVED"] as const;

export const leadVisitorTypes = [
  "BUYER", "OWNER", "PROFESSIONAL", "DEALER", "BLUE_COLLAR_WORKER",
  "WHITE_COLLAR_SEEKER", "MATERIALS_CUSTOMER", "BUILDER", "VENDOR", "OTHER",
] as const;
export type LeadVisitorType = (typeof leadVisitorTypes)[number];
export const leadCreatorRoles = USER_ROLES.filter((role) => role !== "ADMIN");
export const leadVisitorLabels: Record<LeadVisitorType, string> = {
  BUYER: "Buyer", OWNER: "Property Owner", PROFESSIONAL: "Professional", DEALER: "Property Dealer / Broker",
  BLUE_COLLAR_WORKER: "Skilled Worker", WHITE_COLLAR_SEEKER: "Looking for a job", MATERIALS_CUSTOMER: "Looking for construction materials",
  BUILDER: "Builder", VENDOR: "Material Vendor", OTHER: "Other",
};
export const articleSocialPlatforms = ["whatsapp", "facebook", "instagram", "linkedin", "youtube", "x"] as const;
export type ArticleSocialPlatform = (typeof articleSocialPlatforms)[number];
export const articleTopics = ["NEWS", "TAX_LEGAL", "HELP_GUIDES", "INVESTMENT", "LOANS"] as const;
export type ArticleTopic = (typeof articleTopics)[number];
export const articleTopicLabels: Record<ArticleTopic, string> = {
  NEWS: "News", TAX_LEGAL: "Tax & Legal", HELP_GUIDES: "Help Guides", INVESTMENT: "Investment", LOANS: "Loans",
};

export const siteLocales = ["en", "es", "fr", "de", "pt", "zh", "ja", "ar", "hi", "pa", "gu", "ta", "mr", "te", "kn", "bn"] as const;

/** English uses the site root; other supported languages keep their prefix. */
export function localePrefix(locale: string) {
  return locale === "en" || !siteLocales.some((value) => value === locale) ? "" : `/${locale}`;
}

export function localeHome(locale: string) {
  return localePrefix(locale) || "/";
}

export function unlocalizedPath(pathname: string) {
  const parts = pathname.split("/");
  if (siteLocales.some((locale) => locale === parts[1])) parts.splice(1, 1);
  return parts.join("/") || "/";
}

export function safeLoginReturn(value: unknown, fallbackLocale = "en") {
  const locale = siteLocales.some((option) => option === fallbackLocale) ? fallbackLocale : "en";
  const fallback = localeHome(locale);
  if (typeof value !== "string" || value.length > 800 || !value.startsWith("/") || value.startsWith("//") || /[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  const base = "https://login-return.invalid";
  try {
    const url = new URL(value, base);
    const segments = url.pathname.split("/").slice(1);
    if (segments.at(-1) === "") segments.pop();
    const section = unlocalizedPath(url.pathname).split("/")[1] ?? "";
    if (url.origin !== base || ["login", "api", "_next", "__uat", "auth"].includes(section) ||
        segments.some((part) => !/^[a-zA-Z0-9_-]+$/.test(part))) return fallback;
    const pathname = url.pathname === "/en" || url.pathname.startsWith("/en/") ? unlocalizedPath(url.pathname) : url.pathname;
    return pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

// Keep form options and API validation consistent across Node and browser ICU releases.
export const listingCurrencyCodes = [
  "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD",
  "CAD CDF CHF CLP CNY COP CRC CUC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD",
  "HKD HNL HRK HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD",
  "MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG",
  "QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS",
  "UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XDR XOF XPF XSU YER ZAR ZMW ZWG ZWL",
].join(" ").split(" ");

export * from "./data-values.ts";
export * from "./property-listing.ts";
export * from "./business-specialisations.ts";
export * from "./professional-services.ts";
export * from "./skilled-services.ts";

export const AREA_UNITS = [
  "GAJ",
  "MARLA",
  "KANAL",
  "BIGHA",
  "BISWA",
  "MURABBA",
  "ACRE",
  "HECTARE",
  "SQFT",
  "SQM",
] as const;

export type AreaUnit = (typeof AREA_UNITS)[number];



export const propertyBudgetTiers = ["affordable", "mid", "luxury"] as const;
export type PropertyBudgetTier = (typeof propertyBudgetTiers)[number];
export const propertyBudgetBoundaries = {midStarts: 10_500, luxuryAbove: 17_000};
export const propertyCategoryCards = {
  apartment: ["APARTMENT", "STUDIO_APARTMENT", "SERVICED_APARTMENT"],
  plot: ["RESIDENTIAL_PLOT"],
  villa: ["INDEPENDENT_HOUSE", "VILLA"],
  townhouse: ["TOWNHOUSE"],
  builderFloor: ["BUILDER_FLOOR"],
  commercial: ["OFFICE", "SHOP", "SHOWROOM", "WAREHOUSE", "INDUSTRIAL"],
} as const;

export const CURRENCIES = ["INR", "USD", "AED", "GBP"] as const;

export const propertyTypesByCategory = {
  RESIDENTIAL: ["Apartment / Flat", "Independent House", "Villa", "Townhouse", "Builder Floor", "Studio Apartment", "Farm House", "Serviced Apartment", "Paying Guest", "Co-living", "Penthouse"],
  COMMERCIAL: ["Office", "Shop", "Showroom", "Warehouse", "Industrial", "Commercial Building", "Business Center", "Co-working", "Industrial Shed", "Factory", "Hotel", "Restaurant Space", "Godown", "Manufacturing Unit", "Logistics Facility", "Other Industrial Property"],
  PLOT_LAND: ["Residential Plot", "Commercial Plot", "Agricultural Land", "Industrial Plot", "Farm Land", "Institutional Land"],
} as const;

export function propertyTypeKey(value: string) {
  const key = value.trim().toUpperCase().replace(/[\s_-]+/g, "_");
  return ["FLAT", "APARTMENT_/_FLAT", "APARTMENT/FLAT", "APARTMENT_FLAT"].includes(key) ? "APARTMENT" : key;
}
export function propertyTypeLabel(value: string) {
  return propertyTypeKey(value) === "APARTMENT" ? "Apartment / Flat" : value;
}

export const constructionStatuses = ["READY_TO_MOVE", "UNDER_CONSTRUCTION", "NEW_LAUNCH"] as const;
export const propertyPosterRoles = ["OWNER", "DEALER", "BUILDER"] as const;
export function propertyListingSource(role: UserRole) {
  return role === "DEALER" || role === "BUILDER" ? role : "OWNER";
}
export const propertyGalleryLimit = 40;
export const propertyGallerySectionLimits = {Interior: 10, Exterior: 10, "Floor plan": 10, Videos: 5} as const;
export type PropertyGallerySection = keyof typeof propertyGallerySectionLimits;

export function propertyGallerySection(category: unknown, video: boolean): PropertyGallerySection {
  if (video) return "Videos";
  if (category === "Floor plan") return category;
  return ["Exterior", "Building", "Society", "Parking", "Construction progress"].includes(String(category)) ? "Exterior" : "Interior";
}

export function isUploadedVideoUrl(value: unknown): value is string {
  return typeof value === "string" && /^\/api\/v1\/uploads\/[a-f0-9]{64}\.mp4$/.test(value);
}

export function propertyGalleryUrls(data: {mediaUrls?: unknown; videoUrl?: unknown}) {
  const urls = Array.isArray(data.mediaUrls) ? data.mediaUrls.filter((url): url is string => typeof url === "string") : [];
  if (isUploadedVideoUrl(data.videoUrl)) urls.push(data.videoUrl);
  return [...new Set(urls)];
}

export const propertyAmenityValues = {
  parking: ["NO_PARKING", "OPEN_PARKING", "COVERED_PARKING", "OPEN_AND_COVERED"],
  furnishing: ["UNFURNISHED", "SEMI_FURNISHED", "FULLY_FURNISHED"],
  powerBackup: ["NO_BACKUP", "PARTIAL_BACKUP", "FULL_BACKUP"],
} as const;

export const propertyKitchenTypes = {
  AVAILABLE: "Available",
  STANDARD: "Standard kitchen",
  MODULAR: "Modular kitchen",
  KITCHENETTE: "Kitchenette",
  SHARED: "Shared kitchen",
  NO_KITCHEN: "No kitchen",
} as const;

export const propertyAmenityGroups = {
  "Building and access": {
    LIFT: "Passenger lift", SERVICE_LIFT: "Service lift", ACCESSIBLE_ENTRY: "Wheelchair-accessible entrance",
    VISITOR_PARKING: "Visitor parking", EV_CHARGING: "EV charging", BICYCLE_STORAGE: "Bicycle storage",
  },
  "Safety and security": {
    SECURITY: "On-site security", CCTV: "CCTV surveillance", GATED_COMMUNITY: "Gated community",
    INTERCOM: "Intercom", CONTROLLED_ACCESS: "Controlled entry", FIRE_SAFETY: "Fire detection and sprinklers",
  },
  "Recreation and outdoors": {
    FITNESS_CENTRE: "Fitness centre", SWIMMING_POOL: "Swimming pool", CHILDRENS_POOL: "Children’s pool",
    GARDEN: "Garden", PLAY_AREA: "Children’s play area", CLUBHOUSE: "Clubhouse", SPORTS_COURT: "Sports court",
    WALKING_TRACK: "Walking and jogging track", INDOOR_GAMES: "Indoor games room", YOGA_STUDIO: "Yoga and meditation space",
    ROOFTOP_TERRACE: "Shared rooftop terrace", LIBRARY: "Library or reading room", SCREENING_ROOM: "Screening room",
  },
  "Utilities and sustainability": {
    WATER_SUPPLY: "Water supply", WATER_STORAGE: "Water storage", PIPED_GAS: "Piped gas",
    HIGH_SPEED_INTERNET: "High-speed internet", WASTE_COLLECTION: "Waste collection", RAINWATER_HARVESTING: "Rainwater harvesting",
    WATER_RECYCLING: "Water treatment and recycling", SOLAR_POWER: "Solar power",
  },
  "Community and convenience": {
    COMMUNITY_HALL: "Multipurpose community hall", COWORKING: "Coworking space", MEETING_ROOM: "Meeting room",
    CONCIERGE: "Concierge", MAINTENANCE: "On-site maintenance", PARCEL_ROOM: "Parcel room or lockers",
    SHARED_LAUNDRY: "Shared laundry", DAYCARE: "Childcare or daycare", ON_SITE_RETAIL: "On-site shops",
    PET_FRIENDLY: "Pet-friendly building", PET_AREA: "Pet area or dog park",
  },
  "Additional amenities": {OTHER: "Other"},
} as const;

export const propertyAmenities = {
  ...propertyAmenityGroups["Building and access"],
  ...propertyAmenityGroups["Safety and security"],
  ...propertyAmenityGroups["Recreation and outdoors"],
  ...propertyAmenityGroups["Utilities and sustainability"],
  ...propertyAmenityGroups["Community and convenience"],
  ...propertyAmenityGroups["Additional amenities"],
} as const;

export const nearbyPlaceCategories = {
  TRANSIT: "Transit", SCHOOL: "School or college", HEALTHCARE: "Hospital or clinic",
  SHOPPING: "Shopping", BANK: "Bank or ATM", PARK: "Park",
  WORSHIP: "Place of worship", OTHER: "Other",
} as const;
export type NearbyPlaceCategory = keyof typeof nearbyPlaceCategories;
export type NearbyPlace = {name: string; category: NearbyPlaceCategory};
export type PropertyNearbyPlaces = {places: NearbyPlace[]; basis: "area" | "city" | null; city?: string; source?: "geonames" | "osm"};
export const propertyDetailLimits = {highlights: 20, highlightLength: 120, customAmenities: 10, customAmenityLength: 60};
export const propertyReportReasons = {
  INCORRECT_DETAILS: "Incorrect details", NO_LONGER_AVAILABLE: "No longer available",
  DUPLICATE: "Duplicate listing", SUSPICIOUS: "Suspicious listing", OTHER: "Other",
} as const;
export type PropertyReportReason = keyof typeof propertyReportReasons;

export const propertyFurnishingItems = {
  WARDROBE: "Wardrobe", BED: "Bed", SOFA: "Sofa",
  AIR_CONDITIONER: "Air conditioning", REFRIGERATOR: "Refrigerator", WASHING_MACHINE: "Washing machine",
  GEYSER: "Water heater", TELEVISION: "TV", LIGHTS: "Lights", FANS: "Fans",
  DINING_TABLE: "Dining table", MICROWAVE: "Microwave", CURTAINS: "Curtains",
} as const;

export const instantDeliveryProviders = {
  FLIPKART_MINUTES: "Flipkart Minutes", ZEPTO: "Zepto", BLINKIT: "Blinkit",
  INSTAMART: "Swiggy Instamart", BBNOW: "bbnow", AMAZON_NOW: "Amazon Now",
  JIOMART: "JioMart", APNA_MART: "Apna Mart", OTHER: "Other app",
} as const;

export const directoryFeatureCollections = ["dealerProfiles", "serviceProfiles", "workerProfiles", "materialProducts", "jobs"] as const;
export const paidFeatureCollections = ["properties", ...directoryFeatureCollections] as const;
export const listingFeaturePriceId = "LISTING_FEATURE";
export const featureCheckoutStatuses = ["PENDING_REVIEW", "PENDING_VERIFICATION", "APPROVED", "PUBLISHED", "VERIFIED", "AVAILABLE", "BUSY", "OUT_OF_STOCK"] as const;

export function canPayToFeature(collection: string, status: string) {
  return (paidFeatureCollections as readonly string[]).includes(collection) && (featureCheckoutStatuses as readonly string[]).includes(status);
}

export type Currency = (typeof CURRENCIES)[number];

export * from "./catalogue.ts";
export * from "./property-structure.ts";
export * from "./property-fields.ts";
export * from "./material-structure.ts";
export * from "./job-structure.ts";
/** Bootstrap values and legacy aliases. Runtime choices come from the tenant catalogue. */
export const materialCategories = [
  {value: "CEMENT", label: "Cement", aliases: ["Cement & Concrete", "Concrete"]},
  {value: "READY_MIX_CONCRETE", label: "Ready-mix concrete", aliases: ["RMC", "Ready mixed concrete"]},
  {value: "TMT_STEEL", label: "TMT steel", aliases: ["Steel", "TMT", "Steel & TMT", "Steel bars", "TMT bars"]},
  {value: "STRUCTURAL_STEEL", label: "Structural steel", aliases: ["Steel beams", "Steel columns", "Angles", "Channels", "Joists"]},
  {value: "METAL_SHEETS", label: "Metal sheets, plates & coils", aliases: ["Steel sheets", "Aluminium sheets", "GI sheets", "MS plates", "Metal coils"]},
  {value: "STEEL_PIPES", label: "Steel pipes & tubes", aliases: ["MS pipes", "GI pipes", "SS pipes", "Metal tubes"]},
  {value: "BRICKS_BLOCKS", label: "Bricks and blocks", aliases: ["Bricks/Blocks", "Bricks & Blocks", "Bricks", "Blocks", "AAC blocks"]},
  {value: "SAND", label: "Sand", aliases: ["M sand", "Manufactured sand", "River sand", "Plastering sand"]},
  {value: "AGGREGATE", label: "Aggregates & crushed stone", aliases: ["Aggregate", "Aggregates", "Gravel", "Stone chips", "Bajri"]},
  {value: "FLY_ASH", label: "Fly ash & supplementary cement materials", aliases: ["GGBS", "Slag", "Silica fume", "Pozzolans"]},
  {value: "LIME", label: "Lime", aliases: ["Hydrated lime", "Quicklime", "Chuna"]},
  {value: "TILES", label: "Tiles", aliases: ["Tile", "Tiles & Flooring", "Flooring"]},
  {value: "MARBLE", label: "Marble", aliases: ["Marble slabs", "Marble tiles"]},
  {value: "GRANITE", label: "Granite", aliases: ["Granite slabs", "Granite tiles"]},
  {value: "NATURAL_STONE", label: "Natural stone", aliases: ["Sandstone", "Limestone", "Slate", "Kota stone"]},
  {value: "WOOD_VINYL_FLOORING", label: "Wood, laminate & vinyl flooring", aliases: ["Wooden flooring", "Laminate flooring", "Vinyl flooring", "SPC flooring", "LVT flooring"]},
  {value: "PAINTS", label: "Paints", aliases: ["Paint"]},
  {value: "WALL_PUTTY", label: "Wall putty & primers", aliases: ["Putty", "Wall primer", "Cement primer"]},
  {value: "PLASTERS_MORTARS", label: "Plasters & mortars", aliases: ["Ready mix plaster", "Dry mix mortar", "Block jointing mortar"]},
  {value: "GYPSUM_DRYWALL", label: "Gypsum & drywall", aliases: ["Gypsum / Drywall", "Gypsum boards", "Plasterboard", "Drywall boards"]},
  {value: "FALSE_CEILINGS", label: "False ceilings & ceiling systems", aliases: ["Ceiling tiles", "Suspended ceiling", "Ceiling channels"]},
  {value: "CLADDING_PANELS", label: "Cladding & wall panels", aliases: ["ACP", "Aluminium composite panels", "Wall cladding", "HPL cladding"]},
  {value: "WATERPROOFING", label: "Waterproofing materials", aliases: ["Waterproofing", "Waterproof membranes", "Damp proofing"]},
  {value: "INSULATION", label: "Thermal & acoustic insulation", aliases: ["Insulation", "Glass wool", "Rock wool", "Mineral wool", "Acoustic panels", "XPS", "EPS"]},
  {value: "ADHESIVES", label: "Adhesives, sealants & grouts", aliases: ["Adhesives", "Tile adhesive", "Sealants", "Grouts", "Bonding agents"]},
  {value: "CONSTRUCTION_CHEMICALS", label: "Construction chemicals", aliases: ["Concrete admixtures", "Curing compounds", "Repair mortar", "Anchoring chemicals"]},
  {value: "ELECTRICALS", label: "Electricals", aliases: ["Electrical", "Electrical supplies"]},
  {value: "LIGHTING", label: "Lighting & fixtures", aliases: ["LED lights", "Luminaires", "Light fittings", "Outdoor lighting"]},
  {value: "SOLAR_PRODUCTS", label: "Solar products", aliases: ["Solar panels", "Solar water heaters", "Solar inverters"]},
  {value: "HVAC_VENTILATION", label: "HVAC & ventilation materials", aliases: ["Air conditioning", "Ducting", "Ventilation", "Exhaust fans"]},
  {value: "PLUMBING", label: "Plumbing", aliases: ["Pipes", "Plumbing supplies"]},
  {value: "SANITARYWARE", label: "Sanitaryware", aliases: ["Sanitary ware", "Sanitary"]},
  {value: "WATER_TANKS", label: "Water tanks & storage", aliases: ["Water tanks", "Storage tanks", "Overhead tanks"]},
  {value: "PUMPS", label: "Pumps & pumping equipment", aliases: ["Water pumps", "Submersible pumps", "Booster pumps"]},
  {value: "PLYWOOD_BOARDS", label: "Plywood & boards", aliases: ["Plywood / Boards", "Plywood", "MDF", "HDF", "Particle boards", "Blockboards"]},
  {value: "TIMBER", label: "Timber & wood", aliases: ["Timber", "Lumber", "Sawn wood"]},
  {value: "LAMINATES_VENEERS", label: "Laminates & veneers", aliases: ["Decorative laminates", "Veneers", "Sunmica"]},
  {value: "GLASS", label: "Glass & glazing", aliases: ["Glass", "Toughened glass", "Laminated glass", "Glazing"]},
  {value: "DOORS_WINDOWS", label: "Doors & windows", aliases: ["Doors/Windows", "Doors", "Windows", "uPVC windows", "Door frames", "Window frames"]},
  {value: "HARDWARE", label: "Building & architectural hardware", aliases: ["Hardware", "Door handles", "Hinges", "Locks", "Architectural hardware"]},
  {value: "ROOFING", label: "Roofing materials", aliases: ["Roofing", "Roof sheets", "Roof tiles", "Roofing shingles"]},
  {value: "FABRICATION_MATERIALS", label: "Fabrication materials", aliases: ["Fabrication Materials", "Metal fabrication", "Welding materials"]},
  {value: "TOOLS_FASTENERS", label: "Tools & fasteners", aliases: ["Tools & Fasteners", "Hand tools", "Power tools", "Nuts", "Bolts", "Screws", "Anchors"]},
  {value: "FENCING_GATES_RAILINGS", label: "Fencing, gates & railings", aliases: ["Fencing", "Gates", "Railings", "Wire mesh", "Chain link"]},
  {value: "PAVERS_KERBSTONES", label: "Pavers & kerbstones", aliases: ["Paving blocks", "Paver blocks", "Kerb stones", "Interlocking pavers"]},
  {value: "BITUMEN", label: "Bitumen & road materials", aliases: ["Bitumen", "Asphalt", "Bitumen emulsion", "Road construction"]},
  {value: "GEOTEXTILES", label: "Geotextiles & geosynthetics", aliases: ["Geotextiles", "Geogrids", "Geomembranes"]},
  {value: "PRECAST_PRODUCTS", label: "Precast concrete products", aliases: ["Precast slabs", "Precast panels", "Concrete pipes", "Manhole covers"]},
  {value: "SAFETY_EQUIPMENT", label: "Construction safety equipment", aliases: ["PPE", "Safety helmets", "Safety harnesses", "Safety nets"]},
  {value: "KITCHEN_ESSENTIALS", label: "Kitchen sinks & fittings", aliases: ["Kitchen sinks", "Kitchen fittings", "Kitchen essentials"]},
  {value: "OTHER", label: "Other materials", aliases: ["General", "Building materials"]},
] as const;

/** Shared guest choices and master-catalogue search aliases.
 * Coverage checked against https://www.birlapivot.com/category and
 * https://www.moglix.com/all-categories on 2026-12-08.
 */
export function canonicalMaterialCategory(code: string, name = "") {
  const normalize=(value:string)=>value.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g,"");
  const match=(text:string)=>materialCategories.find(entry=>[entry.value,entry.label,...entry.aliases].some(value=>normalize(value)===normalize(text)));
  return match(code)||(name?match(name):undefined);
}
export function materialCategoryImage(code: string, name = "") {
  const category=canonicalMaterialCategory(code,name);
  return "/images/material-categories/"+(category?.value??"OTHER").toLowerCase().replaceAll("_","-")+".png";
}
export function isMaterialCategoryImage(value: string) {
  return materialCategories.some(category=>materialCategoryImage(category.value)===value);
}

export function searchMaterialCategories(query: string) {
  const normalize = (text: string) => text.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const term = normalize(query);
  return materialCategories.filter(({value, label, aliases}) => [value, label, ...aliases].some(text => normalize(text).includes(term)));
}

export const materialUnits = [
  {value: "BAG", label: "Bag", aliases: ["Bags", "50 kg bag"]},
  {value: "PIECE", label: "Piece", aliases: ["Pieces", "PCS", "PC", "Nos", "Each", "Unit", "EA"]},
  {value: "BOX", label: "Box", aliases: ["Boxes", "Carton", "Cartons"]},
  {value: "PACK", label: "Pack", aliases: ["Packs", "Packet"]},
  {value: "SET", label: "Set", aliases: ["Sets"]},
  {value: "ROLL", label: "Roll", aliases: ["Rolls"]},
  {value: "SHEET", label: "Sheet", aliases: ["Sheets"]},
  {value: "PALLET", label: "Pallet", aliases: ["Pallets"]},
  {value: "KG", label: "Kilogram (kg)", aliases: ["Kilogram", "Kilograms", "KGS"]},
  {value: "TONNE", label: "Metric tonne (t)", aliases: ["Tonne", "Tonnes", "Metric ton", "MT", "T"]},
  {value: "LB", label: "Pound (lb)", aliases: ["Pound", "Pounds", "LBS"]},
  {value: "US_TON", label: "US short ton", aliases: ["Short ton"]},
  {value: "L", label: "Litre (L)", aliases: ["Litre", "Litres", "Liter", "Liters", "LTR"]},
  {value: "US_GAL", label: "US gallon", aliases: []},
  {value: "M", label: "Metre (m)", aliases: ["Metre", "Metres", "Meter", "Meters"]},
  {value: "FT", label: "Foot (ft)", aliases: ["Foot", "Feet"]},
  {value: "SQM", label: "Square metre (m²)", aliases: ["Square meter", "Square metre", "M2"]},
  {value: "SQFT", label: "Square foot (ft²)", aliases: ["Square foot", "Square feet", "SQ FT", "FT2"]},
  {value: "M3", label: "Cubic metre (m³)", aliases: ["Cubic meter", "Cubic metre", "CUM"]},
  {value: "CFT", label: "Cubic foot (ft³)", aliases: ["Cubic foot", "Cubic feet", "FT3"]},
  {value: "YD3", label: "Cubic yard (yd³)", aliases: ["Cubic yard", "Cubic yards"]},
  {value: "SQYD", label: "Square yard", aliases: ["Square yards", "Sq yd"]},
  {value: "RUNNING_FT", label: "Running foot", aliases: ["Running feet"]},
  {value: "OTHER", label: "Other", aliases: []},
] as const;

type MaterialOption<T extends string> = {value: T; label: string; aliases: readonly string[]};

export function materialOptionValue<T extends string>(options: readonly MaterialOption<T>[], input: unknown): T | undefined {
  if (typeof input !== "string") return undefined;
  const key = (text: string) => text.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const normalized = key(input);
  return options.find(({value, label, aliases}) => [value, label, ...aliases].some((name) => key(name) === normalized))?.value;
}

export type DeliveryCity = {id: string; name: string; countryCode: string; region: string};
export const MAX_RESUME_BYTES = 10 * 1024 * 1024;

export const materialPublicationStatuses = ["DRAFT", "PUBLISHED", "PAUSED", "OUT_OF_STOCK"] as const;

export const workspaceSubmissionStatuses = {
  properties: "PENDING_REVIEW",
  dealerProfiles: "PENDING_VERIFICATION",
  materialProducts: "PUBLISHED",
  materialRfqs: "OPEN",
  serviceProfiles: "PENDING_REVIEW",
  jobs: "PENDING_REVIEW",
  workerProfiles: "PENDING_REVIEW",
  builderProjects: "PENDING_REVIEW",
} as const;

export function normalizeContactPhone(value: string) {
  const text = value.trim();
  if (!/^\+?[0-9 ().-]+$/.test(text)) return undefined;
  const canonical = text.replace(/[ ().-]/g, "");
  return /^\+?\d{7,15}$/.test(canonical) ? canonical : undefined;
}

export const VERIFICATION_STATUSES = [
  "UNVERIFIED",
  "PENDING",
  "CHANGES_REQUESTED",
  "VERIFIED",
  "REJECTED",
  "EXPIRED",
  "SUSPENDED",
] as const;

export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const MODERATION_STATUSES = [
  "DRAFT",
  "PENDING_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "PUBLISHED",
  "PAUSED",
  "REJECTED",
  "EXPIRED",
  "ARCHIVED",
  "SUSPENDED",
] as const;

export type ModerationStatus = (typeof MODERATION_STATUSES)[number];

export interface FieldError {
  field: string;
  message: string;
  code?: string;
}

export interface ApiError {
  code: string;
  message: string;
  fieldErrors?: FieldError[];
  requestId?: string;
  path?: string;
}

export interface ResponseMeta {
  requestId: string;
  timestamp?: string;
  nextCursor?: string | null;
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
}

export type ApiResponse<T> =
  | { data: T; meta: ResponseMeta; error?: never }
  | { data?: never; meta?: Pick<ResponseMeta, "timestamp">; error: ApiError };

export * from "./listing-moderation.ts";

export * from "./role-profiles.ts";
export * from "./worker-trades.ts";
export * from "./profile-url.ts";
export * from "./site-pages.ts";
export * from "./material-catalogue.ts";
export * from "./inquiries.ts";
export * from "./addresses.ts";
export * from "./price-amounts.ts";
export * from "./location-search.ts";
export * from "./home-finance.ts";
export * from "./article-collections.ts";
