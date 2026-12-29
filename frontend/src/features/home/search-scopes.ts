import {projectCategories} from "../projects/project-categories";
import {type CatalogueEntry, AREA_UNITS,professionalServiceGroup,professionalServiceGroups} from "@the-property-pillar/contracts";
import {propertyAmenityFields} from "@/config/property-amenities";
import {workerRateBases,workerTradeGroup,workerTradeGroups} from "@the-property-pillar/contracts";
import {jobEmploymentChoices,jobWorkModeChoices,recruitmentCategories} from "@the-property-pillar/contracts";

export const marketplaceSearchScopes = {
  properties: {label: "Properties", route: "properties", placeholder: "searchPlaces", fixed: undefined},
  dealers: {label: "Property Dealers", route: "dealers", placeholder: "searchDealersPlaceholder", fixed: undefined},
  builders: {label: "Builders", route: "builders", placeholder: "searchBuildersPlaceholder", fixed: undefined},
  projects: {label: "Builder Projects", route: "projects", placeholder: "searchProjectsPlaceholder", fixed: undefined},
  materials: {label: "Construction Materials", route: "materials", placeholder: "searchMaterialsPlaceholder", fixed: undefined},
  finance: {label: "Home Loans & EMI", route: "finance-services", fixed: undefined},
  legal: {label: "Legal & Vastu Services", route: "professionals", fixed: {scope: "legal-vastu"}},
  professionals: {label: "Construction, Architecture & Interiors", route: "professionals", placeholder: "searchProfessionalsPlaceholder", fixed: {scope: "building-services"}},
  jobs: {label: "Real Estate Jobs", route: "jobs", placeholder: "searchJobsPlaceholder", fixed: undefined},
  workers: {label: "Skilled Workers", route: "workers", placeholder: "searchWorkersPlaceholder", fixed: undefined},
} as const;
export type MarketplaceSearchScope = keyof typeof marketplaceSearchScopes;
type Option = {value: string; label: string};
export type DirectoryFilter = {key: string; label: string; options: readonly Option[]};
export const displayOption = (value: string): string => value.includes("_") || /^[A-Z]+$/.test(value)
  ? value.toLowerCase().replaceAll("_", " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase()) : value;
const values = (entries: readonly string[]): Option[] => entries.map((value) => ({value, label: displayOption(value)}));
export function directoryFilterOptions(scope: MarketplaceSearchScope, facets: Record<string, string[]>,catalogue:readonly CatalogueEntry[]=[],selection:Record<string,string|undefined>={}): DirectoryFilter[] {
  const facet = (key: string, label: string) => ({key, label, options: values(facets[key] ?? [])});
  const taxonomy=(kind:string)=>catalogue.filter(row=>row.kind===kind).map(row=>({value:row.code,label:row.label}));
  const experience = {key: "experience", label: "Minimum experience", options: (facets.experience ?? []).filter(v=>Number(v)>0).sort((a,b)=>Number(a)-Number(b)).map((value) => ({value, label: value + "+ years"}))};
  const professional=taxonomy("PROFESSIONAL_CATEGORY"),services=professional.filter(row=>!selection.professionalGroup||professionalServiceGroup(row.value)?.code===selection.professionalGroup);
  const groupOptions=professionalServiceGroups.filter(group=>professional.some(row=>professionalServiceGroup(row.value)?.code===group.code)).map(group=>({value:group.code,label:group.name}));
  const config: Partial<Record<MarketplaceSearchScope, DirectoryFilter[]>> = {
    properties: [
      ...propertyAmenityFields,
      {key: "unit", label: "Area unit", options: AREA_UNITS.map((value) => ({value, label: value}))},
      {key: "rera", label: "RERA", options: [{value: "1", label: "RERA number available"}]},
    ],
    projects: [{key: "category", label: "Development type", options: values(projectCategories)}],
    dealers: [facet("state", "State / region"), facet("locality", "Locality / area"), facet("specialization", "Specialization"),
      {key: "propertyType", label: "Property type", options: (facets.propertyType ?? []).map(value => ({value, label: value === "APARTMENT" ? "Apartment / Flat" : displayOption(value)}))},
      {key: "intent", label: "Listing purpose", options: (facets.intent ?? []).map(value => ({value, label: ({SALE: "Buy", RENT: "Rent", LEASE: "Lease"} as Record<string,string>)[value] || displayOption(value)}))},
      {key: "verification", label: "Verification", options: (facets.verification ?? []).map(value => ({value, label: value === "VERIFIED" ? "Verified profiles" : "Not verified"}))},
      {key: "hasListings", label: "Property listings", options: (facets.hasListings ?? []).map(value => ({value, label: value === "1" ? "With published properties" : "No current properties"}))},
      {key: "featured", label: "Featured", options: (facets.featured ?? []).map(value => ({value, label: "Featured dealers only"}))},
      {key: "rera", label: "Agent RERA", options: (facets.rera ?? []).map(value => ({value, label: "Registration available"}))}, experience],
    materials: [{key: "category", label: "Material category", options: taxonomy("MATERIAL_CATEGORY")}, facet("brand", "Brand"), facet("availability", "Availability")],
    legal: [{key:"serviceType",label:"Legal & Vastu service",options:services.filter(row=>professionalServiceGroup(row.value)?.code==="LEGAL_DOCUMENTATION"||row.value==="VASTU_CONSULTANT")}, experience],
    professionals: [{key:"professionalGroup",label:"Service category",options:groupOptions},{key:"serviceType",label:"Service",options:services}, experience],
    jobs: [
      {key:"jobCategory",label:"Job category",options:taxonomy("JOB_CATEGORY").sort((a,b)=>{const rank=(code:string)=>{const index=recruitmentCategories.findIndex(row=>row.code===code);return index<0?100:index;};return rank(a.value)-rank(b.value);})},
      {key: "workMode", label: "Work mode", options: jobWorkModeChoices},
      {key: "employment", label: "Employment type", options: jobEmploymentChoices},
      {key: "acceptingApplications", label: "Applications", options: [{value: "1", label: "Accepting applications"}]},
    ],
    workers: [{key:"tradeGroup",label:"Skill group",options:workerTradeGroups.filter(group=>catalogue.some(row=>row.kind==="TRADE"&&workerTradeGroup(row.code)?.code===group.code)).map(group=>({value:group.code,label:group.name}))},{key:"trade",label:"Primary or additional skill",options:taxonomy("TRADE").filter(row=>!selection.tradeGroup||workerTradeGroup(row.value)?.code===selection.tradeGroup)},{key:"rateBasis",label:"Rate basis",options:values(workerRateBases)}, {key: "availability", label: "Availability", options: values(["AVAILABLE", "BUSY"])}],
  };
  return (config[scope] ?? []).filter(({options}) => options.length > 0);
}
