import type {Metadata} from "next";
import {directorySeo} from "./directory-seo";
const names:Record<string,string>={
  builders:"Builders and developers",
  properties:"Properties for sale and rent",jobs:"Property and construction jobs",materials:"Building materials",
  projects:"Builder projects",dealers:"Property dealers",professionals:"Property professionals",workers:"Skilled workers",
  "post-property":"Post property for free","finance-services":"Home loans and EMI calculator",
  "materials/add-product":"Add a building material product","materials/request-quote":"Building materials",
  "professionals/register":"Register as a professional","professionals/request":"Request professional services",
  "projects/new":"Post a builder project","dealers/register":"Register as a property dealer","workers/register":"Register as a skilled worker","jobs/apply":"Apply for a job","jobs/post":"Post a property or construction job",
};
export function marketplaceMetadata(section:string,query:Record<string,string|string[]|undefined>={},locale="en"):Metadata{
  const city=typeof query.city==="string"?query.city.trim().slice(0,120):"";
  let title=names[section]??section.replaceAll("-"," ").replace(/^./,s=>s.toUpperCase());
  if(section==="properties"){
    title=query.intent==="RENT"?"Homes for rent":query.intent==="LEASE"?"Properties for lease":query.intent==="SALE"?"Homes for sale":title;
  }
  if(city&&["properties","jobs","materials","projects","dealers","professionals","workers"].includes(section))title+=" in "+city;
  return {title:{absolute:title+" – The Property Pillar"},description:section==="post-property"?"Post your property for free. Add property details, photos and location, then submit to the administrator for review.":title+". Explore listings and connect with relevant businesses on The Property Pillar.",...directorySeo(section,query,locale)};
}

