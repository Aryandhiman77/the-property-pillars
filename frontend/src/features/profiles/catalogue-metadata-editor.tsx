"use client";
import {useState} from "react";
import {catalogueModules,catalogueSlug,cataloguePurposes,catalogueFilterKeys,catalogueFormFieldKeys,siteLocales,type CatalogueMetadata,type CatalogueKind} from "@the-property-pillar/contracts";
import {listingCountries} from "@/config/listing-geography";
import {MaterialInput,MaterialSelect,MaterialTextarea} from "@/components/ui/material-fields";
import css from "./profiles.module.css";
import {materialBrowseGroups,type MaterialBrowseGroup} from "@the-property-pillar/contracts";
const label=(value:string)=>value.replace(/([a-z])([A-Z])/g,"$1 $2").replaceAll("_"," ");
export function CatalogueMetadataEditor({kind,code,value,onChange,errors}:{kind:CatalogueKind;code:string;value:CatalogueMetadata;onChange:(value:CatalogueMetadata)=>void;errors:Record<string,string>}){
 const [aliases,setAliases]=useState((value.aliases??[]).join(", ")),[language,setLanguage]=useState("en");
 const change=<K extends keyof CatalogueMetadata>(key:K,next:CatalogueMetadata[K])=>onChange({...value,[key]:next});
 const translated=value.translations?.[language];
 return <details style={{marginBlock:18}}><summary>Category presentation and availability</summary>
  <p>Modules: {Object.entries(catalogueModules).filter(([,kinds])=>(kinds as readonly string[]).includes(kind)).map(([module])=>module).join(", ")}. The entry ID, code and parent remain stable.</p>
  <div className={css.fields}>
   {kind==="MATERIAL_CATEGORY"&&<label>Material browsing group<MaterialSelect aria-label="Material browsing group" value={value.materialGroup??""} onChange={event=>change("materialGroup",(event.target.value||undefined) as MaterialBrowseGroup|undefined)}><option value="">Default mapping / unclassified</option>{materialBrowseGroups.map(group=><option key={group.code} value={group.code}>{group.label}</option>)}</MaterialSelect><small>Navigation mapping only. Existing product classifications and IDs remain unchanged.</small></label>}
   <label>Slug<MaterialInput aria-label="Category slug" value={value.slug??""} placeholder={catalogueSlug(code)} maxLength={160} onChange={event=>change("slug",event.target.value||undefined)}/></label>
   <label>Icon<MaterialSelect aria-label="Category icon" value={value.icon??""} onChange={event=>change("icon",event.target.value||undefined)}><option value="">Default icon</option>{["building","house","layers","wrench","briefcase","users","paint-bucket","package","hard-hat"].map(icon=><option key={icon} value={icon}>{label(icon)}</option>)}</MaterialSelect></label>
   <label>Description<MaterialTextarea aria-label="Category description" value={value.description??""} maxLength={1000} onChange={event=>change("description",event.target.value)}/></label>
   <label>Legacy names and aliases<MaterialTextarea aria-label="Category aliases" value={aliases} placeholder="Separate aliases with commas" onChange={event=>{setAliases(event.target.value);change("aliases",event.target.value.split(/[,\n]/).map(v=>v.trim()).filter(Boolean));}}/><small>Old names remain searchable after renaming an entry.</small></label>
   <label>Supported countries<select multiple aria-label="Category supported countries" size={6} value={value.supportedCountries??[]} onChange={event=>change("supportedCountries",[...event.target.selectedOptions].map(option=>option.value))}>{listingCountries.map(country=><option key={country.value} value={country.value}>{country.label}</option>)}</select><small>No selection means all countries; parent restrictions still apply.</small></label>
   <fieldset><legend>Supported purposes</legend>{cataloguePurposes.map(purpose=><label key={purpose} style={{display:"block"}}><input type="checkbox" checked={value.supportedPurposes?.includes(purpose)??false} onChange={event=>change("supportedPurposes",event.target.checked?[...(value.supportedPurposes??[]),purpose]:value.supportedPurposes?.filter(v=>v!==purpose))}/> {label(purpose)}</label>)}<small>No selection inherits the module and parent rules.</small></fieldset>
  </div>
  <details><summary>Applicable filters and form fields</summary><p>Choose supported controls for this category. Existing required-field rules remain in force.</p><div className={css.fields}>{(["applicableFilters","applicableFormFields"] as const).map(key=><fieldset key={key}><legend>{key==="applicableFilters"?"Filters":"Form fields"}</legend>{(key==="applicableFilters"?catalogueFilterKeys:catalogueFormFieldKeys).map(field=><label key={field} style={{display:"block"}}><input type="checkbox" checked={value[key]?.includes(field)??false} onChange={event=>change(key,event.target.checked?[...(value[key]??[]),field]:value[key]?.filter(v=>v!==field))}/> {label(field)}</label>)}</fieldset>)}</div></details>
  <details><summary>Translation labels</summary><label>Language<MaterialSelect aria-label="Category translation language" value={language} onChange={event=>setLanguage(event.target.value)}>{siteLocales.map(locale=><option key={locale} value={locale}>{locale}</option>)}</MaterialSelect></label><div className={css.fields}>
   <label>Translated name<MaterialInput aria-label="Translated category name" value={translated?.name??""} maxLength={160} onChange={event=>{const translations={...value.translations};if(event.target.value)translations[language]={...translated,name:event.target.value};else delete translations[language];change("translations",translations);}}/></label>
   <label>Translated description<MaterialTextarea aria-label="Translated category description" disabled={!translated?.name} value={translated?.description??""} maxLength={1000} onChange={event=>change("translations",{...value.translations,[language]:{name:translated!.name,description:event.target.value}})}/></label>
  </div></details>
  {Object.entries(errors).filter(([key])=>key.startsWith("catalogue")).map(([key,message])=><p key={key} role="alert">{message}</p>)}
 </details>;
}
