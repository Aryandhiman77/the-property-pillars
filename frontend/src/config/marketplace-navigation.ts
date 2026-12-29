import {localePrefix, type ProfessionalServiceGroup} from "@the-property-pillar/contracts";
import {marketplaceNavigationLabels} from "@/i18n/marketplace-navigation-labels";
import type {AppLocale} from "@/i18n/config";
type Link = {label:string;href:string};
type Translate = (key:string)=>string;
export function marketplaceMainLinks(locale:AppLocale,t:Translate,articles:string):Link[] {
 const n=marketplaceNavigationLabels(locale),prefix=localePrefix(locale);
 return [
  [t("homesForSale"),"/properties?intent=SALE"],[t("homesForRent"),"/properties?intent=RENT"],[n.lease,"/properties?intent=LEASE"],
  [t("projects"),"/projects"],[t("dealers"),"/dealers"],[n.builders,"/builders"],[t("professionals"),"/professionals"],
  [t("workers"),"/workers"],[t("buildingMaterials"),"/materials"],[t("loanHeroLabel"),"/finance-services"],
  [t("jobs"),"/jobs"],[articles,"/articles"],
 ].map(([label,path])=>({label,href:prefix+path}));
}
export function marketplaceServiceLinks(locale:AppLocale,t:Translate):Link[] {
 const n=marketplaceNavigationLabels(locale),prefix=localePrefix(locale);
 const groups: readonly [string,ProfessionalServiceGroup][]=[
  [n.construction,"CONSTRUCTION_CONTRACTING"],[n.interior,"INTERIOR_DESIGN"],[n.legal,"LEGAL_DOCUMENTATION"],
  [n.maintenance,"HOME_MAINTENANCE"],[n.management,"PROPERTY_MANAGEMENT"],
 ];
 return [{label:t("professionals"),href:prefix+"/professionals"},{label:t("workers"),href:prefix+"/workers"},
  ...groups.map(([label,code])=>({label,href:prefix+"/professionals?"+new URLSearchParams({professionalGroup:code})}))];
}
export function marketplaceMoreLinks(locale:AppLocale,t:Translate,articles:string):Link[] {
 const n=marketplaceNavigationLabels(locale),prefix=localePrefix(locale);
 const paths=["/dealers","/builders","/finance-services","/jobs","/articles"];
 return [...marketplaceMainLinks(locale,t,articles).filter(link=>paths.some(path=>link.href===prefix+path)),
  {label:t("loanCalculator"),href:prefix+"/finance-services#emi-calculator"},{label:n.support,href:prefix+"/info/contact"}];
}
