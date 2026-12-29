"use client";
import {catalogueMatches,type CatalogueKind} from "@the-property-pillar/contracts";
import {useCatalogue} from "./use-catalogue";
export function CatalogueLabel({kind,value,fallback}:{kind:CatalogueKind;value:string;fallback?:string}){
 const {items}=useCatalogue(kind);
 return <>{items?.find(entry=>catalogueMatches(entry,value))?.label??fallback??value}</>;
}
