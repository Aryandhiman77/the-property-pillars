import {localePrefix} from "@the-property-pillar/contracts";
import {setRequestLocale} from 'next-intl/server';
import {notFound} from 'next/navigation';
import {isAppLocale} from '@/i18n/config';
import {MarketplaceShell,MarketplaceBreadcrumbs} from '@/features/marketplace/marketplace-shell';
import {MaterialSupplierDirectory} from '@/features/materials/supplier-directory';
export const metadata={title:'Construction material suppliers'};
export default async function SuppliersPage({params}:{params:Promise<{locale:string}>}){const {locale}=await params;if(!isAppLocale(locale))notFound();setRequestLocale(locale);return <MarketplaceShell><MarketplaceBreadcrumbs locale={locale} parent={{title:'Construction materials',href:`${localePrefix(locale)}/materials`}} current="Suppliers" homeIcon/><MaterialSupplierDirectory locale={locale}/></MarketplaceShell>;}
