import {isSharedLiving,propertyBrowseDefinitions} from "./property-structure.ts";
export type PropertyFamily="residential"|"commercial"|"industrial"|"land"|"shared"|"unknown";
export function propertyFamily(data:Record<string,unknown>):PropertyFamily{
 const type=String(data.propertyType??"").toUpperCase().replace(/[\s-]+/g,"_"),category=String(data.propertyCategory??"").toUpperCase();
 if(category==="PLOT_LAND"||(propertyBrowseDefinitions.find(g=>g.code==="PLOT_LAND")!.types as readonly string[]).includes(type))return "land";
 if(category==="INDUSTRIAL"||(propertyBrowseDefinitions.find(g=>g.code==="INDUSTRIAL_LOGISTICS")!.types as readonly string[]).includes(type))return "industrial";
 if(isSharedLiving(data))return "shared";
 if(category!=="COMMERCIAL"&&(propertyBrowseDefinitions.find(g=>g.code==="RESIDENTIAL")!.types as readonly string[]).includes(type))return "residential";
 if((propertyBrowseDefinitions.find(g=>g.code==="COMMERCIAL")!.types as readonly string[]).includes(type))return "commercial";
 return category==="RESIDENTIAL"?"residential":category==="COMMERCIAL"?"commercial":"unknown";
}
/** Visibility only. Do not clear or rewrite hidden legacy fields. */
export function propertyFieldApplies(key:string,data:Record<string,unknown>){
 const family=propertyFamily(data),known=family!=="unknown";
 if(["bhk","configuration","bedrooms","halls","balconies","kitchenType","studyRooms","servantRooms","pujaRooms","utilityRooms","balconyArea","terraceArea","superBuiltUpArea"].includes(key))return !known||family==="residential";
 if(["bathrooms","carpetArea","furnishing","furnishingItems"].includes(key)&&family==="industrial")return false;
 if(["bathrooms","furnishing","furnishingItems","floorNumber","totalFloors","floorLabel","interiorCondition","flooring","tower","towerCount","buildingType","buildingAge","constructionYear","lifts","serviceLift","carpetArea","builtUpArea","constructionStatus"].includes(key))return family!=="land";
 if(["plotLength","plotWidth","boundary","cornerPlot","landUse","ownershipDetails","approvalInformation","availableUtilities"].includes(key))return family==="land";
 if(key==="plotArea")return !known||["land","industrial"].includes(family)||["INDEPENDENT_HOUSE","VILLA","TOWNHOUSE","FARM_HOUSE"].includes(String(data.propertyType));
 if(["ceilingHeight","floorLoad","powerLoad","loadingBays","truckAccess","storageCapacity","availableFacilities"].includes(key))return !known||family==="industrial";
 if(["workstations","cabins","meetingRooms","conferenceRooms","pantry","buildingGrade","seatingCapacity"].includes(key))return family==="commercial"&&["OFFICE","BUSINESS_CENTER","CO_WORKING","RESTAURANT_SPACE","HOTEL"].includes(String(data.propertyType));
 if(["frontage","entranceWidth","washroomType","fitOut","permittedUse","powerSupply"].includes(key))return !known||family==="commercial";
 if(["availableBeds","foodAvailability","electricityCharges","wifi","laundry","housekeeping","attachedBathroom","moveInDate"].includes(key))return family==="shared"&&["RENT","LEASE"].includes(String(data.listingIntent))&&data.offeringScope!=="Entire property";
 if(["securityDeposit","priceFrequency","leaseTerm","noticePeriod","lockIn","maintenanceIncluded","availableFrom"].includes(key))return ["RENT","LEASE"].includes(String(data.listingIntent));
 return true;
}
export function residentialSearch(filters:Record<string,unknown>){
 const data=propertySearchData(filters),family=propertyFamily(data);
 return family==="residential"||family==="unknown";
}
export function propertySearchData(filters:Record<string,unknown>):Record<string,unknown>{
 const group=String(filters.browseGroup||filters.category||filters.segment||"");
 const category=group==="INDUSTRIAL_LOGISTICS"?"INDUSTRIAL":group==="ALL"?"":group;
 const types=String(filters.types||filters.propertyType||"").split(",").filter(Boolean);
 if(category)return {propertyCategory:category,propertyType:types.length===1?types[0]:undefined};
 const families=[...new Set(types.map(propertyType=>propertyFamily({propertyType})))];
 return {propertyType:types.length===1?types[0]:undefined,propertyCategory:families.length===1?({residential:"RESIDENTIAL",commercial:"COMMERCIAL",industrial:"INDUSTRIAL",land:"PLOT_LAND",shared:"PG_SHARED",unknown:""}[families[0]!]??""):""};
}
export const propertyPaymentFrequencies=["Daily","Weekly","Monthly","Quarterly","Yearly"] as const;
export const propertyNumericFilters=[
 {key:"minBathrooms",field:"bathrooms",label:"Minimum bathrooms / washrooms",max:100},
 {key:"minClearHeight",field:"ceilingHeight",label:"Minimum clear height (metres)",max:100000},
 {key:"minPowerCapacity",field:"powerLoad",label:"Minimum power capacity (kW)",max:1e15},
 {key:"minRoadWidth",field:"roadWidth",label:"Minimum road width (metres)",max:100000},
 {key:"minSeatingCapacity",field:"seatingCapacity",label:"Minimum seating capacity",max:1000000},
] as const;
/** Comparisons use one currency, transaction purpose and rental price basis. No FX/time conversion. */
export function propertyComparisonContext(filters:Record<string,unknown>){
 const hasPrice=["minPrice","maxPrice"].some(key=>filters[key]!=null&&filters[key]!=="")||String(filters.sort||"").startsWith("price-");
 if(!hasPrice)return null;
 const intent=["SALE","RENT","LEASE"].includes(String(filters.intent))?String(filters.intent):"SALE";
 const currency=/^[A-Z]{3}$/.test(String(filters.currency))?String(filters.currency):"INR";
 return {intent,currency,...intent!=="SALE"?{priceFrequency:(propertyPaymentFrequencies as readonly string[]).includes(String(filters.priceFrequency))?String(filters.priceFrequency):"Monthly",priceBasis:["PROPERTY","BED","ROOM"].includes(String(filters.priceBasis))?String(filters.priceBasis):"PROPERTY"}:{}};
}
