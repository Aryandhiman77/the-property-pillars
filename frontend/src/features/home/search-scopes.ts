import {projectCategories} from "../projects/project-categories";
import {materialCategories, AREA_UNITS} from "@the-property-pillar/contracts";
import {propertyAmenityFields} from "@/config/property-amenities";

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
export function directoryFilterOptions(scope: MarketplaceSearchScope, facets: Record<string, string[]>): DirectoryFilter[] {
  const facet = (key: string, label: string) => ({key, label, options: values(facets[key] ?? [])});
  const experience = {key: "experience", label: "Minimum experience", options: (facets.experience ?? []).filter(v=>Number(v)>0).sort((a,b)=>Number(a)-Number(b)).map((value) => ({value, label: value + "+ years"}))};
  const config: Partial<Record<MarketplaceSearchScope, DirectoryFilter[]>> = {
    properties: [
      ...propertyAmenityFields,
      {key: "unit", label: "Area unit", options: AREA_UNITS.map((value) => ({value, label: value}))},
      {key: "rera", label: "RERA", options: [{value: "1", label: "RERA number available"}]},
    ],
    projects: [{key: "category", label: "Project category", options: values(projectCategories)}],
    dealers: [facet("state", "State / region"), facet("locality", "Locality / area"), facet("specialization", "Specialization"),
      {key: "propertyType", label: "Property type", options: (facets.propertyType ?? []).map(value => ({value, label: value === "APARTMENT" ? "Apartment / Flat" : displayOption(value)}))},
      {key: "intent", label: "Listing purpose", options: (facets.intent ?? []).map(value => ({value, label: ({SALE: "Buy", RENT: "Rent", LEASE: "Lease"} as Record<string,string>)[value] || displayOption(value)}))},
      {key: "verification", label: "Verification", options: (facets.verification ?? []).map(value => ({value, label: value === "VERIFIED" ? "Verified profiles" : "Not verified"}))},
      {key: "hasListings", label: "Property listings", options: (facets.hasListings ?? []).map(value => ({value, label: value === "1" ? "With published properties" : "No current properties"}))},
      {key: "featured", label: "Featured", options: (facets.featured ?? []).map(value => ({value, label: "Featured dealers only"}))},
      {key: "rera", label: "Agent RERA", options: (facets.rera ?? []).map(value => ({value, label: "Registration available"}))}, experience],
    materials: [{key: "category", label: "Material category", options: materialCategories}, facet("brand", "Brand"), facet("availability", "Availability")],
    legal: [facet("serviceType", "Legal & Vastu service"), experience],
    professionals: [facet("serviceType", "Professional service"), experience],
    jobs: [
      {key: "employment", label: "Employment type", options: values(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP"])},
      {key: "workMode", label: "Work mode", options: values(["ON_SITE", "HYBRID", "REMOTE"])},
      {key: "acceptingApplications", label: "Applications", options: [{value: "1", label: "Accepting applications"}]},
    ],
    workers: [facet("trade", "Work purpose"), {key: "availability", label: "Availability", options: values(["AVAILABLE", "BUSY"])}],
  };
  return (config[scope] ?? []).filter(({options}) => options.length > 0);
}
