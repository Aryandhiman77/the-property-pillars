import {propertyCompletion,propertyRequiredFields,isGoogleMapsLink,propertyFieldApplies} from "@the-property-pillar/contracts";
import {listingFieldSection,publicListingStage} from "./listing-steps";

export function listingStepErrors(title:string,description:string,data:Record<string,unknown>,stage?:number) {
  const inScope=(key:string)=>stage===undefined || publicListingStage(listingFieldSection(key))===stage;
  const errors:Record<string,string>={};
  for(const key of propertyCompletion(title,description,data).missing.filter(inScope)){
    errors[key]=key==="title"?"Enter a listing title with at least 2 characters.":key==="description"?"Describe the property in at least 50 characters.":
      key==="mediaUrls"?"Add at least one property photo or video.":key==="consentAccepted"?"Confirm that the listing details are accurate.":
      ["price","maxPrice","areaValue","openParkingArea","coveredParkingArea"].includes(key)?"Enter a value greater than zero.":"Complete this required field.";
  }
  if(inScope("postalCode") && data.countryCode==="IN" && data.postalCode && !/^[1-9]\d{5}$/.test(String(data.postalCode)))errors.postalCode="Enter a valid six-digit Indian PIN code.";
  for(const key of ["bedrooms","bathrooms","totalFloors"])if(propertyFieldApplies(key,data)&&inScope(key) && data[key]!=="" && data[key]!=null &&
    (!Number.isInteger(Number(data[key])) || Number(data[key])<(key==="totalFloors"?1:0) || Number(data[key])>(key==="totalFloors"?250:100)))errors[key]="Enter a valid whole number.";
  if(inScope("maxPrice") && data.priceMode==="RANGE" && Number(data.maxPrice)<Number(data.price))errors.maxPrice="Maximum price must be at least the starting price.";
  if(inScope("googleMapsUrl") && data.googleMapsUrl && !isGoogleMapsLink(String(data.googleMapsUrl)))errors.googleMapsUrl="Enter a Google Maps place or share link.";
  if(propertyFieldApplies("totalFloors",data)&&inScope("totalFloors") && data.totalFloors && data.floorNumber!=="" && Number(data.floorNumber)>Number(data.totalFloors))errors.totalFloors="Total floors cannot be below the property floor.";
  if(inScope("state")&&data.countryCode==="IN"&&!data.state)errors.state="Choose the state or region.";
  if(inScope("instantDeliveryApps")&&data.instantDeliveryAvailable==="YES"&&!String(data.instantDeliveryApps??"").trim())errors.instantDeliveryApps="Select an instant delivery app.";
  if(inScope("instantDeliveryOther")&&String(data.instantDeliveryApps??"").split(",").map(s=>s.trim()).includes("OTHER")&&!String(data.instantDeliveryOther??"").trim())errors.instantDeliveryOther="Enter the other delivery app.";
  if(inScope("customAmenities")&&String(data.amenities??"").split(",").map(s=>s.trim()).includes("OTHER")&&!String(data.customAmenities??"").trim())errors.customAmenities="Enter at least one other amenity.";
  return errors;
}
export const requiredListingFields=(data:Record<string,unknown>)=>new Set(["title","description",...propertyRequiredFields(data),
  ...(data.countryCode==="IN"?["state"]:[]),...(data.instantDeliveryAvailable==="YES"?["instantDeliveryApps"]:[]),
  ...(String(data.instantDeliveryApps??"").includes("OTHER")?["instantDeliveryOther"]:[]),...(String(data.amenities??"").includes("OTHER")?["customAmenities"]:[])]);

