import {propertySpecificationFields} from "@the-property-pillar/contracts";
const baseListingSections = [
  {
    step: 1,
    stage: 0,
    label: "Property details",
    keys: [
      "listingKind",
      "listingIntent",
      "propertyCategory",
      "propertyType",
      "propertyTypeOther",
      "projectOrSociety",
      "constructionStatus",
      "projectLaunchDate",
      "possessionDate",
      "availableFrom",
      "bedrooms",
      "bathrooms",
      "areaValue",
      "areaUnit",
      "floorNumber",
      "totalFloors",
      "hasBasement",
      "basementLevel",
      "title",
    ],
  },
  {
    step: 3,
    stage: 0,
    label: "Location & registration",
    keys: [
      "countryCode",
      "postalCode",
      "state",
      "city",
      "locality",
      "addressLine",
      "googleMapsUrl",
      "reraApplicable",
      "reraAuthority",
      "reraNumber",
    ],
  },
  {
    step: 9,
    stage: 0,
    label: "Pricing",
    keys: [
      "priceMode",
      "price",
      "currency",
      "maxPrice",
      "priceFrequency",
      "securityDeposit",
      "maintenance",
    ],
  },
  { step: 10, stage: 1, label: "Photos & videos", keys: ["mediaUrls"] },
  {
    step: 8,
    stage: 1,
    label: "Amenities & parking",
    keys: [
      "evCharging",
      "parking",
      "openParkingArea",
      "coveredParkingArea",
      "furnishing",
      "furnishingItems",
      "amenities",
      "customAmenities",
      "instantDeliveryAvailable",
      "instantDeliveryApps",
      "instantDeliveryOther",
    ],
  },
  {
    step: 14,
    stage: 1,
    label: "Nearby places & description",
    keys: ["description", "contactPhone"],
  },
  { step: 17, stage: 2, label: "Listing cards", keys: [] },
  { step: 18, stage: 2, label: "Publication", keys: ["consentAccepted"] },
];
// Keep the existing compact stages. Supported extra fields live in their optional details.
const placedFields=new Set(baseListingSections.flatMap(section=>section.keys));
export const listingSections=baseListingSections.map(section=>({...section,keys:[...section.keys,...Object.entries(propertySpecificationFields).filter(([key,definition])=>!placedFields.has(key)&&key!=="listingReference"&&(definition[0]==="Pricing"?9:definition[0]==="Location"?3:1)===section.step).map(([key])=>key)]}));
export const stageStarts = [1, 10, 17] as const;
export function listingSection(step: number) {
  // Older drafts store the original dashboard wizard's step number.
  return (
    listingSections.find((s) => s.step === step) ??
    listingSections[
      step === 2 || step === 4 || step === 5
        ? 0
        : step === 6 || step === 7
          ? 4
          : step <= 13
            ? 3
            : 5
    ]
  );
}
export function publicListingStage(step: number) {
  return listingSection(step).stage;
}
export function listingFieldSection(key: string) {
  return listingSections.find((s) => s.keys.includes(key))?.step ?? 1;
}


