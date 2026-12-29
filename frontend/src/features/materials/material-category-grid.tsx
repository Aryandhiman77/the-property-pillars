"use client";
import {localePrefix,materialCategoryImage} from "@the-property-pillar/contracts";
import Image from 'next/image';
import Link from 'next/link';
import {CategorySkeletons} from "@/components/ui/content-skeleton";
import {useCatalogue} from "@/features/marketplace/use-catalogue";
import {useState} from 'react';
import {ArrowRight,Layers} from 'lucide-react';
import {useListingQuery} from '@/features/marketplace/use-listing-query';
import {useDiscoveryLocation as useSiteLocation} from '@/features/location/use-discovery-location';
import {scopedLocationHref,discoveryLocationScopeParams} from '@/features/location/discovery-location';
import {imageSource} from '@/lib/image-source';
import type {MaterialCategory} from './supplier-types';
import css from './material-category-grid.module.css';

const categoryFallback=(code:string)=>/CEMENT/.test(code)?'cement':/STEEL|TMT|REBAR/.test(code)?'steel':/BRICK|BLOCK/.test(code)?'bricks':/TILE|MARBLE|GRANITE|FLOOR/.test(code)?'tiles':/PAINT|PRIMER/.test(code)?'paints':/ELECTRIC|WIRE|LIGHT/.test(code)?'electrical':null;
const categoryPhotos={cement:'65 362 465 172',steel:'567 362 465 172',bricks:'1070 362 465 172',tiles:'65 636 465 143',paints:'567 636 465 143',electrical:'1070 636 465 143'};
export function MaterialCategoryImage({category}:{category:Pick<MaterialCategory,'name'|'code'|'imageUrl'|'productImage'>}){
  const [failed,setFailed]=useState<string[]>([]),fallback=categoryFallback(category.code),sources=[imageSource(category.imageUrl),materialCategoryImage(category.code,category.name),imageSource(category.productImage)];
  const source=sources.find(src=>src&&!failed.includes(src));
  const photo=fallback?<svg viewBox={categoryPhotos[fallback]} preserveAspectRatio="xMidYMid slice" role="img" aria-label={category.name} style={{width:'100%',height:'100%',display:'block'}}><image href="/images/material-categories/catalogue.jpg" width="1600" height="901"/></svg>:null;
  const builtIn=!category.imageUrl||category.imageUrl.includes('/images/material-categories/');
  return builtIn&&photo?photo:source?<Image src={source} alt={category.name} fill unoptimized sizes="(max-width:600px) 140px,180px" onError={()=>setFailed(old=>[...old,source])}/>:photo??<Layers size={32} aria-hidden="true"/>;
}
export function MaterialCategoryGrid({categories,locale,compact=false,advertiser,locationQuery="",slider=false}:{categories:MaterialCategory[];locale:string;compact?:boolean;advertiser?:string;locationQuery?:string;slider?:boolean}){
  const catalogue=useCatalogue("MATERIAL_CATEGORY");
  const label=(category:MaterialCategory)=>catalogue.items?.find(row=>row.id===category.id||row.code===category.code)?.label??category.name;
  const card=(category:MaterialCategory)=><Link key={category.id} href={`${localePrefix(locale)}/materials?${new URLSearchParams([...new URLSearchParams(locationQuery),["category",category.code],...(advertiser?[["mSupplier",advertiser]]:[])])}`} className={css.category}>
    <span className={css.image}><MaterialCategoryImage category={category}/></span><strong>{label(category)}</strong>{!compact&&<small>{category.count.toLocaleString(locale)} {category.count===1?'material':'materials'}</small>}
  </Link>;
  return <div className={css.grid} data-slider={slider||undefined} data-compact={compact||undefined} aria-label={slider?"Material categories":undefined}>{categories.map(card)}</div>;
}
export function MaterialCategorySection({locale,strip=false}:{locale:string;strip?:boolean}){
  const {place}=useSiteLocation();
  const catalogue=useCatalogue("MATERIAL_CATEGORY",{country:place?.countryCode});
  const path='/public/materials/categories?'+discoveryLocationScopeParams(place);
  const [attempt,retry]=useState(0),result=useListingQuery<MaterialCategory[]>(path,{retry:attempt,waitForLocation:true});
  const categories=result.data,error=result.error?.message??'';
  const catalogueHref=scopedLocationHref(`${localePrefix(locale)}/materials`,place);
  if(strip)return <section className={`market-width ${css.stripSection}`} id="material-categories" aria-label="Browse material categories" data-material-category-strip>
    <nav className={css.stripTrack} aria-label="Material categories">
      <Link href={catalogueHref} className={css.stripItem}><span className={css.stripImage}><Image src="/images/daylight/building-materials-still-life.webp" alt="" fill sizes="36px"/></span><strong>All Materials</strong></Link>
      {categories?.slice(0,20).map(category=><Link key={category.id} href={scopedLocationHref(`${localePrefix(locale)}/materials`,place,{category:category.code})} className={css.stripItem}>
        <span className={css.stripImage}><MaterialCategoryImage category={category}/></span><strong>{catalogue.items?.find(row=>row.id===category.id||row.code===category.code)?.label??category.name} <span>({category.count.toLocaleString(locale)})</span></strong>
      </Link>)}
      {!categories&&!error&&<CategorySkeletons count={5} pills/>}{!categories&&error&&<span className={css.stripStatus} role={error?'alert':'status'}>{error||'Loading categories…'}{error&&<button type="button" onClick={()=>retry(n=>n+1)}>Retry</button>}</span>}
    </nav>
    <Link className={css.stripAll} href={catalogueHref}>View all materials <ArrowRight size={15} aria-hidden="true"/></Link>
  </section>;
  return <section className={`market-width ${css.section}`} id="material-categories" aria-labelledby="material-category-heading"><header><div><span className={css.eyebrow}>Build with the right materials</span><h2 id="material-category-heading">Browse material categories</h2><p>Explore construction supplies by category, with live listing counts.</p></div><Link href={scopedLocationHref(`${localePrefix(locale)}/materials`,place)}>View all materials<ArrowRight size={17}/></Link></header>
    {categories?<>{categories.length?<MaterialCategoryGrid categories={categories.slice(0,20)} locale={locale} slider/>:<p>No materials are listed in this location yet.</p>}</>:!error?<CategorySkeletons/>:<p role="alert">{error}{error&&<button type="button" onClick={()=>retry(n=>n+1)}>Retry categories</button>}</p>}
  </section>;
}
