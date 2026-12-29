import type {Metadata} from "next";
import Link from "next/link";
import {notFound} from "next/navigation";
import {setRequestLocale} from "next-intl/server";
import {catalogueModules,localePrefix,type CatalogueModule} from "@the-property-pillar/contracts";
import {isAppLocale} from "@/i18n/config";
import {publicCatalogueModule} from "@/features/marketplace/catalogue-api";
import {MarketplaceShell,MarketplaceBreadcrumbs} from "@/features/marketplace/marketplace-shell";
export const dynamic="force-dynamic";
type Props={params:Promise<{locale:string;module:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{const {locale,module}=await params;return {title:`${module} categories`,alternates:{canonical:`${localePrefix(locale)}/categories/${module}`}};}
export default async function CategoriesPage({params}:Props){const {locale,module}=await params;if(!isAppLocale(locale)||!Object.hasOwn(catalogueModules,module))notFound();setRequestLocale(locale);const items=await publicCatalogueModule(module as CatalogueModule,locale),groups=[...new Set(items.map(row=>row.semantic))];return <MarketplaceShell><MarketplaceBreadcrumbs locale={locale} current="Categories"/><section className="market-width" style={{paddingBlock:28}}><h1>{module.charAt(0).toUpperCase()+module.slice(1)} categories</h1>{groups.map(group=><section key={group}><h2>{group==="productType"?"Product types":group==="skill"?"Skills":group==="specialisation"?"Specialisations":group==="subcategory"?"Subcategories":"Categories"}</h2><ul>{items.filter(row=>row.semantic===group).map(row=><li key={row.id}><Link href={`${localePrefix(locale)}/categories/${module}/${row.id}/${encodeURIComponent(row.slug)}`}>{row.label}</Link></li>)}</ul></section>)}</section></MarketplaceShell>;}
