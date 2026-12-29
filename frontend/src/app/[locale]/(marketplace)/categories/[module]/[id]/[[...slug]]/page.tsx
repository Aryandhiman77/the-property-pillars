import type {Metadata} from "next";
import Link from "next/link";
import {notFound,permanentRedirect} from "next/navigation";
import {setRequestLocale} from "next-intl/server";
import {catalogueModules,catalogueFilter,localePrefix,projectDevelopmentTypes,type CatalogueModule} from "@the-property-pillar/contracts";
import {isAppLocale} from "@/i18n/config";
import {publicCatalogueEntry} from "@/features/marketplace/catalogue-api";
import {MarketplaceShell,MarketplaceBreadcrumbs} from "@/features/marketplace/marketplace-shell";
import {DiscoveryLink} from "@/features/location/discovery-link";
export const dynamic="force-dynamic";
type Props={params:Promise<{locale:string;module:string;id:string;slug?:string[]}>};
async function entry(props:Props){const p=await props.params;if(!isAppLocale(p.locale)||!Object.hasOwn(catalogueModules,p.module)||!/^[a-zA-Z0-9_-]{1,100}$/.test(p.id))notFound();const row=await publicCatalogueEntry(p.module as CatalogueModule,p.id,p.locale);if(!row)notFound();return {...p,row,module:p.module as CatalogueModule};}
export async function generateMetadata(props:Props):Promise<Metadata>{const {locale,module,row}=await entry(props);return {title:row.label,description:row.description||`Browse ${row.label.toLowerCase()} listings and services.`,alternates:{canonical:`${localePrefix(locale)}/categories/${module}/${row.id}/${encodeURIComponent(row.slug)}`}};}
export default async function CategoryPage(props:Props){
 const {locale,module,id,slug,row}=await entry(props);setRequestLocale(locale);
 const canonical=`${localePrefix(locale)}/categories/${module}/${row.id}/${encodeURIComponent(row.slug)}`;
 if(id!==row.id||slug?.join("/")!==row.slug)permanentRedirect(canonical);
 let target:CatalogueModule=module,key:string=catalogueFilter(module,row.kind),value=row.kind.endsWith("SUBCATEGORY")?row.id:row.code;
 if(["builders","dealers"].includes(module))target="properties";
 if(module==="projects"){key=projectDevelopmentTypes.some(type=>type===row.name)?"category":"type";value=row.name;}
 if(row.kind==="SKILL"){key="q";value=row.name;}
 if(row.kind==="PROFESSIONAL_SUBCATEGORY"){const parent=row.parentId?await publicCatalogueEntry(module,row.parentId,locale):null;key="serviceType";value=parent?.code??row.code;}
 return <MarketplaceShell><MarketplaceBreadcrumbs locale={locale} parent={{title:"Categories",href:`${localePrefix(locale)}/categories/${module}`}} current={row.label}/><section className="market-width" style={{paddingBlock:28}}><small>{({category:"Category",subcategory:"Subcategory",productType:"Property type",skill:row.kind==="TRADE"?"Trade":"Skill",specialisation:"Specialisation"})[row.semantic]}</small><h1>{row.label}</h1>{row.description&&<p>{row.description}</p>}{row.parentId&&<p><Link href={`${localePrefix(locale)}/categories/${module}/${row.parentId}`}>View parent category</Link></p>}<DiscoveryLink href={`${localePrefix(locale)}/${target}?${new URLSearchParams({[key]:value})}`} className="market-button">{target==="properties"&&module!==target?"View properties":row.kind==="PROFESSIONAL_SUBCATEGORY"?"View professionals in this category":"Browse matching listings"}</DiscoveryLink></section></MarketplaceShell>;
}
