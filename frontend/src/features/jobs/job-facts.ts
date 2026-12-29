import {listingCurrencyCodes,jobEmploymentLabel,jobWorkModeLabel} from "@the-property-pillar/contracts";
import {countryName} from "@/config/listing-geography";
import type {Listing} from "@/features/marketplace/directory";
export const jobText=(value:unknown)=>typeof value==="string"?value.trim():"";
export function jobFacts(item:Listing,locale:string) {
  const data=item.data,currency=data.currency==null?"INR":jobText(data.currency).toUpperCase();
  const amount=(value:unknown)=>listingCurrencyCodes.includes(currency)&&typeof value==="number"&&Number.isFinite(value)&&value>=0?new Intl.NumberFormat(locale==="en"&&currency==="INR"?"en-IN":locale,{style:"currency",currency,maximumFractionDigits:0}).format(value):"";
  const min=data.salaryMin,max=data.salaryMax,inverted=typeof min==="number"&&typeof max==="number"&&max<min;
  return {employer:jobText(data.employerName),location:[...new Set([jobText(data.city),countryName(data.countryCode)].filter(Boolean))].join(", "),
    salary:inverted?"Not disclosed":[...new Set([amount(min),amount(max)].filter(Boolean))].join(" – ")||"Not disclosed",
    employment:jobEmploymentLabel(data.employmentType)||jobEmploymentLabel(data.jobType),mode:jobWorkModeLabel(data.workMode),
    experience:typeof data.experienceYears==="number"&&Number.isInteger(data.experienceYears)&&data.experienceYears>=0&&data.experienceYears<=80?(data.experienceYears===0?"Fresher":`${data.experienceYears} ${data.experienceYears===1?"year":"years"}`):"Not specified"};
}
