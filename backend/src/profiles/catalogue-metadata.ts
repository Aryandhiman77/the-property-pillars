import {z} from "zod";
import {catalogueFilterKeys,catalogueFormFieldKeys,cataloguePurposes,catalogueKinds,siteLocales,materialBrowseGroupCodes} from "@the-property-pillar/contracts";

const text=z.string().trim().max(1000),label=z.string().trim().min(1).max(160);
export const catalogueMetadataInput=z.object({
 slug:z.string().trim().min(1).max(160).regex(/^[\p{Letter}\p{Number}]+(?:-[\p{Letter}\p{Number}]+)*$/u).optional(),
 description:text.optional(),icon:z.string().max(60).regex(/^[a-z][a-z0-9-]*$/).optional(),
 aliases:z.array(label).max(60).optional(),supportedCountries:z.array(z.string().regex(/^[A-Z]{2}$/)).max(250).optional(),
 supportedPurposes:z.array(z.enum(cataloguePurposes)).max(6).optional(),
 materialGroup:z.enum(materialBrowseGroupCodes).optional(),
 applicableFilters:z.array(z.enum(catalogueFilterKeys)).max(catalogueFilterKeys.length).optional(),
 applicableFormFields:z.array(z.enum(catalogueFormFieldKeys)).max(catalogueFormFieldKeys.length).optional(),
 translations:z.record(z.enum(siteLocales),z.object({name:label,description:text.optional()}).strict()).optional(),
}).strict();
export function readCatalogueMetadata(value:unknown):z.infer<typeof catalogueMetadataInput>{const result=catalogueMetadataInput.safeParse(value);return result.success?result.data:{};}
export function isCatalogueKind(value:string):value is typeof catalogueKinds[number]{return catalogueKinds.some(kind=>kind===value);}
