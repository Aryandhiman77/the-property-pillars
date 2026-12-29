"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import Image from "next/image";
import Link from "next/link";
import {useState} from "react";
import {Package, Pencil, Sparkles} from "lucide-react";
import {isUploadedVideoUrl, materialOptionValue, materialUnits} from "@the-property-pillar/contracts";
import {imageSource} from "@/lib/image-source";
import type {Listing} from "@/features/marketplace/directory";
import {cost} from "@/features/marketplace/listing-price";
import {PropertyContact} from "@/features/marketplace/property-contact";
import styles from "./product-card.module.css";

const text=(value:unknown)=>typeof value==="string"?value.trim():"";
const stockLabels:Record<string,string>={IN_STOCK:"In stock",LIMITED_STOCK:"Limited stock",MADE_TO_ORDER:"Made to order",ON_REQUEST:"Availability on request",TEMPORARILY_UNAVAILABLE:"Temporarily unavailable",OUT_OF_STOCK:"Out of stock"};

type Management={onOpen:()=>void;editable:boolean;updatedAt:string};
export function MaterialProductCard({item,locale,listView=false,draftMedia,management}:{item:Listing;locale:string;listView?:boolean;draftMedia?:{url:string;video:boolean}[];management?:Management}){
  const data=item.data, href=draftMedia?"#":`${localePrefix(locale)}/materials/${encodeURIComponent(item.id)}`;
  const sources=[...new Set(draftMedia?draftMedia.filter(file=>!file.video).map(file=>file.url):
    (Array.isArray(data.mediaUrls)?data.mediaUrls:[]).filter(url=>typeof url==="string"&&!isUploadedVideoUrl(url)).map(imageSource).filter(Boolean))];
  const imageKey=JSON.stringify(sources);
  const [image,setImage]=useState({key:imageKey,index:0,loaded:false});
  const current=image.key===imageKey?image:{key:imageKey,index:0,loaded:false};
  const source=sources[current.index], loaded=Boolean(source&&current.loaded);
  const brand=text(data.brand), unit=text(data.unitLabel)||materialUnits.find(unit=>unit.value===materialOptionValue(materialUnits,data.unit))?.label||text(data.unit);
  const model=text(data.model)||text(data.variant), summary=text(data.summary)||text(item.description)||text(data.specification);
  const minimum=typeof data.minimumOrderQuantity==="number"&&Number.isFinite(data.minimumOrderQuantity)&&data.minimumOrderQuantity>0?new Intl.NumberFormat(locale==="en"?"en-IN":locale,{maximumFractionDigits:3}).format(data.minimumOrderQuantity):"";
  const orderUnit=data.minimumOrderQuantity!==1&&["Bag","Piece","Box","Pack","Set","Roll","Sheet","Pallet"].includes(unit)?unit==="Box"?"Boxes":unit+"s":unit;
  const stock=item.status==="OUT_OF_STOCK"?"OUT_OF_STOCK":text(data.availabilityStatus);
  const price=cost(item,locale)||"Price on request";
  const brandTone=/ultratech/i.test(brand)?"gold":/^acc$/i.test(brand)?"rose":/ambuja/i.test(brand)?"blue":"neutral";
  const preview=<><span className={styles.placeholder} aria-hidden="true"><Package size={32}/></span>
    {source&&<Image key={source} src={source} alt={item.title} fill unoptimized sizes="(max-width: 700px) 110px, 160px"
      onLoad={()=>setImage(previous=>previous.key===imageKey&&previous.index!==current.index?previous:{...current,loaded:true})}
      onError={()=>setImage(previous=>previous.key===imageKey&&previous.index!==current.index?previous:{...current,index:current.index+1,loaded:false})}/>}</>;
  const updated=management?new Date(management.updatedAt):null;
  return <article className={styles.card} data-listing-id={item.id} data-directory="materials" data-view={listView?"list":"grid"} data-management={Boolean(management)||undefined}>
    <div className={styles.visual}>
      {management?<button type="button" className={styles.image} aria-label={`Open ${item.title}`} data-loaded={loaded||undefined} onClick={management.onOpen}>{preview}</button>
        :<Link href={href} className={styles.image} aria-label={`View ${item.title}`} data-loaded={loaded||undefined}>{preview}</Link>}
      {(item.featured||data.featured===true)&&<span className={styles.featured}><Sparkles size={11} aria-hidden="true"/>Featured</span>}
    </div>
    <div className={styles.body}>
      {(brand||stockLabels[stock])&&<div className={styles.topline}>{brand&&<span className={styles.brand} data-tone={brandTone}>{brand}</span>}
        {stockLabels[stock]&&<span className={styles.stock} data-status={stock}>{stockLabels[stock]}</span>}</div>}
      <h2>{management?<button type="button" onClick={management.onOpen}>{item.title}</button>:<Link href={href}>{item.title}</Link>}</h2>
      {(model||unit)&&<p className={styles.meta}>{model||unit}</p>}
      {summary&&<p className={styles.description}>{summary}</p>}
      <div className={styles.pricing} data-pricing={text(data.pricingType)}><strong data-on-request={price==="Price on request"||undefined}>{price}</strong>{unit&&price!=="Price on request"&&<small>/ {unit}</small>}</div>
    </div>
    <footer className={styles.footer}>
      {minimum&&<span className={styles.minimum}>Min. order: {minimum}{orderUnit?" "+orderUnit:""}</span>}
      {management?<button className={styles.action} type="button" aria-label={`${management.editable?"Edit":"View"} ${item.title}`} onClick={management.onOpen}>{management.editable&&<Pencil size={12} aria-hidden="true"/>}{management.editable?"Edit material":"View details"}</button>
        :draftMedia?<span className={styles.action}>Enquiry</span>:<PropertyContact id={item.id} locale={locale} materialTitle={item.title} actionsClassName={styles.actions}
          renderActions={({enquire,busy,canEnquire})=>canEnquire?<button className={styles.action} type="button" disabled={busy} aria-haspopup="dialog" onClick={enquire}>Request quote</button>:<Link className={styles.action} href={href}>View material</Link>}/>}
    </footer>
    {management&&<div className={styles.management}><span className={styles.status} data-status={item.status}>{item.status.toLowerCase().replaceAll("_"," ")}</span>
      {updated&&Number.isFinite(updated.getTime())&&<time dateTime={management.updatedAt}>Updated {new Intl.DateTimeFormat(locale,{dateStyle:"medium"}).format(updated)}</time>}</div>}
  </article>;
}
