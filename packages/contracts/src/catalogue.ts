import type {MasterKind} from "./role-profiles.ts";

/** Taxonomy kinds remain distinct from roles, purposes, attributes and statuses. */
export const catalogueKinds=["PROPERTY_CATEGORY","PROPERTY_TYPE","MATERIAL_CATEGORY","MATERIAL_SUBCATEGORY","PROFESSIONAL_CATEGORY","PROFESSIONAL_SUBCATEGORY","TRADE","JOB_CATEGORY","SKILL"] as const satisfies readonly MasterKind[];
export type CatalogueKind=typeof catalogueKinds[number];
export const legacyCatalogueCodes:Partial<Record<CatalogueKind,Record<string,string>>>={PROPERTY_TYPE:{FLAT:"APARTMENT"}};
export const catalogueModules={
 properties:["PROPERTY_CATEGORY","PROPERTY_TYPE"],projects:["PROPERTY_CATEGORY","PROPERTY_TYPE"],
 dealers:["PROPERTY_CATEGORY","PROPERTY_TYPE"],builders:["PROPERTY_CATEGORY","PROPERTY_TYPE"],
 materials:["MATERIAL_CATEGORY","MATERIAL_SUBCATEGORY"],professionals:["PROFESSIONAL_CATEGORY","PROFESSIONAL_SUBCATEGORY"],
 workers:["TRADE"],jobs:["JOB_CATEGORY","SKILL"],
} as const satisfies Record<string,readonly CatalogueKind[]>;
export type CatalogueModule=keyof typeof catalogueModules;
export const cataloguePurposes=["SALE","RENT","LEASE","HIRE","SUPPLY","EMPLOYMENT"] as const;
/** Legacy project-development classification is an attribute, not a role/category tree. */
export const projectDevelopmentTypes=["Residential","Commercial","Mixed use","Plotted development","Retail","Industrial","Hospitality","Other"] as const;
const projectDevelopmentLabels:Record<string,string>={Residential:"Residential Projects",Commercial:"Commercial Projects",Industrial:"Industrial Projects","Plotted development":"Plotted Developments","Mixed use":"Mixed-use Developments"};
export function projectDevelopmentLabel(value:string){return projectDevelopmentLabels[value]??value;}
export function projectDevelopmentValue(value:unknown){return typeof value==="string"?Object.keys(projectDevelopmentLabels).find(key=>projectDevelopmentLabels[key]!.toLowerCase()===value.trim().toLowerCase())??value:value;}
export type CataloguePurpose=typeof cataloguePurposes[number];
export type CatalogueMetadata={
 slug?:string;description?:string;icon?:string;aliases?:string[];supportedCountries?:string[];supportedPurposes?:CataloguePurpose[];
 materialGroup?:import("./material-structure.ts").MaterialBrowseGroup;
 applicableFilters?:string[];applicableFormFields?:string[];translations?:Record<string,{name:string;description?:string}>;
};
export type CatalogueEntry={
 id:string;kind:CatalogueKind;code:string;parentId:string|null;name:string;label:string;slug:string;description:string;icon:string|null;imageUrl:string|null;
 sortOrder:number;active:boolean;modules:CatalogueModule[];semantic:"category"|"subcategory"|"productType"|"skill"|"specialisation";
 aliases:string[];supportedCountries:string[];supportedPurposes:CataloguePurpose[];applicableFilters:string[];applicableFormFields:string[];
 translations:NonNullable<CatalogueMetadata["translations"]>;createdAt:string;updatedAt:string;legacyAliasOf?:string;
 materialGroup?:import("./material-structure.ts").MaterialBrowseGroup;
};
export const catalogueSemantics:Record<CatalogueKind,CatalogueEntry["semantic"]>={PROPERTY_CATEGORY:"category",PROPERTY_TYPE:"productType",MATERIAL_CATEGORY:"category",MATERIAL_SUBCATEGORY:"subcategory",PROFESSIONAL_CATEGORY:"category",PROFESSIONAL_SUBCATEGORY:"specialisation",TRADE:"skill",JOB_CATEGORY:"category",SKILL:"skill"};
export const catalogueKey=(value:string)=>value.normalize("NFKC").trim().toLocaleLowerCase("en").replace(/[^\p{Letter}\p{Number}]+/gu,"");
export const catalogueSlug=(value:string)=>value.normalize("NFKC").trim().toLocaleLowerCase("en").replace(/[^\p{Letter}\p{Number}]+/gu,"-").replace(/^-|-$/g,"");
export function catalogueMatches(entry:Pick<CatalogueEntry,"id"|"code"|"name"|"slug"|"aliases">&Partial<Pick<CatalogueEntry,"label"|"translations">>,value:string){const key=catalogueKey(value);return [entry.id,entry.code,entry.name,entry.slug,...entry.aliases,...entry.label?[entry.label]:[],...Object.values(entry.translations??{}).map(row=>row.name)].some(v=>catalogueKey(v)===key);}
export function catalogueSupports(meta:CatalogueMetadata,country?:string,purpose?:string){return (!country||!meta.supportedCountries?.length||meta.supportedCountries.includes(country))&&(!purpose||!meta.supportedPurposes?.length||meta.supportedPurposes.some(value=>value===purpose));}
export function catalogueLabel(entry:Pick<CatalogueEntry,"name"|"translations">,locale:string){return entry.translations[locale]?.name||entry.translations[locale.split("-")[0]??locale]?.name||entry.name;}
export function catalogueFilter(module:CatalogueModule,kind:CatalogueKind){
 if(kind==="MATERIAL_SUBCATEGORY"||kind==="PROFESSIONAL_SUBCATEGORY")return "subcategoryId";
 if(kind==="PROPERTY_TYPE")return "types";
 if(kind==="PROPERTY_CATEGORY")return "segment";
 if(module==="workers")return "trade";
 if(module==="professionals")return "serviceType";
 if(module==="jobs"&&kind==="JOB_CATEGORY")return "jobCategory";
 return "category";
}
export const catalogueFilterKeys=["priceFrequency","priceBasis","minBathrooms","minClearHeight","minPowerCapacity","minRoadWidth","minSeatingCapacity","cornerPlot","landUse","facing","segment","types","category","jobCategory","subcategoryId","trade","serviceType","minPrice","maxPrice","currency","bedrooms","minArea","maxArea","unit","construction","availability","experience","rating","brand","mBrand","mUnit","mAvailability","mPricing","mDelivery","mSpec","workMode","employment","acceptingApplications","rera","featured","verifiedSeller","parking","furnishing","powerBackup"] as const;
export const catalogueFormFieldKeys=["configuration","entranceWidth","powerSupply","seatingCapacity","storageCapacity","availableFacilities","ownershipDetails","approvalInformation","availableUtilities","availableBeds","foodAvailability","electricityCharges","wifi","laundry","housekeeping","attachedBathroom","moveInDate","offeringScope","rentalUnit","roomSharing","occupancyCapacity","propertyCategory","propertyType","propertyTypeOther","listingIntent","price","maxPrice","currency","areaValue","areaUnit","bedrooms","bathrooms","constructionStatus","category","subcategoryId","unit","brand","specifications","indicativePrice","minimumOrderQuantity","deliveryAvailable","categoryId","trade","skills","specializations","yearsExperience","serviceType","serviceRate","rateBasis","employmentType","workMode","salaryMin","salaryMax","qualifications","experience","countryCode"] as const;
