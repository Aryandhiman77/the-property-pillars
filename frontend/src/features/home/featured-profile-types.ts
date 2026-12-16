export type FeaturedContact = {id:string;advertiserId:string;phone:boolean;whatsapp:boolean};
export type FeaturedCard = {
  name:string; verified?:boolean; location?:string; specialty?:string; detail?:string; cover?:string; logo?:string;
  href?:string; listingsHref?:string; contactHref?:string; membership?:string; activity?:string;
  locations?:string[]; saleCount?:number; rentCount?:number; yearsExperience?:number; propertyCount?:number;
  rating?:number; reviewCount?:number; whatsappHref?:string;
  contact?:FeaturedContact;
  coverSource?:"profile"|"office"|"property";coverFallback?:string;
};

export type FeaturedDealerIdentity = {
  id:string;verified?:boolean;fullName:string;profileLogoUrl:string|null;profileLocation:string|null;path:string|null;
  coverUrl?:string;locations?:string[];agencyName?:string;saleCount?:number;rentCount?:number;yearsExperience?:number;propertyCount?:number;
  coverSource?:"profile"|"office"|"property";coverFallbackUrl?:string;whatsappHref?:string;rating?:number;reviewCount?:number;
  contact?:FeaturedContact;
};
