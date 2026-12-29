"use client";
import {localePrefix} from "@the-property-pillar/contracts";
import Image from 'next/image';
import Link from 'next/link';
import {useEffect,useId,useRef,useState} from 'react';
import {ArrowRight,ArrowUpRight,BadgeCheck,ChevronLeft,ChevronRight,LoaderCircle,MapPin,MessageSquare,Package,Phone,Share2,Star,Store,Truck,X} from 'lucide-react';
import {isUploadedVideoUrl,materialCategories,materialUnits,materialOptionValue} from '@the-property-pillar/contracts';
import {ApiClientError,apiRequest} from '@/lib/api/client';
import {imageSource} from '@/lib/image-source';
import {countryName} from '@/config/listing-geography';
import {PropertyContact} from '@/features/marketplace/property-contact';
import {AdvertiserReviews} from '@/features/marketplace/advertiser-reviews';
import {ReportProblem} from '@/features/marketplace/property-report';
import {useMarketplaceAuth} from '@/features/auth/marketplace-session';
import {cost} from '@/features/marketplace/listing-price';
import type {Listing} from '@/features/marketplace/directory';
import {useCatalogue} from "@/features/marketplace/use-catalogue";
import {catalogueMatches} from "@the-property-pillar/contracts";
import {HomeRail} from '@/features/home/home-rail';
import {MaterialArticles} from './material-articles';
import {ContentCardSkeletons,SkeletonLines} from '@/components/ui/content-skeleton';
import {SupplierCover} from './supplier-cover';
import {MaterialProductCard} from './product-card';
import css from './product-details.module.css';

const text=(v:unknown)=>typeof v==='string'?v.trim():'';
export type Supplier={id:string;name:string;logo:string|null;cover:string|null;coverFallback?:string|null;location:string;verified:boolean;featured:boolean;rating:number|null;reviewCount:number;productCount:number;materialId:string;materialTitle:string;hasPhone:boolean};
type Discovery={supplier:Supplier;similar:Listing[];suppliers:Supplier[]};
type Spec={name:string;unit?:string|null;value:unknown};

function SupplierAvatar({supplier}:{supplier:Supplier}){
  const [failed,setFailed]=useState(false),source=imageSource(supplier.logo);
  return <span className={css.avatar}>{source&&!failed?<Image src={source} width={46} height={46} alt="" unoptimized onError={()=>setFailed(true)}/>:<Store size={25} aria-hidden="true"/>}</span>;
}
function SupplierRating({supplier}:{supplier:Supplier}){
  return supplier.rating!==null&&supplier.reviewCount>0?<span className={css.rating}><Star size={15} fill="currentColor" aria-hidden="true"/><strong>{supplier.rating.toFixed(1)}</strong><span>({supplier.reviewCount} supplier reviews)</span></span>:<span className={css.noRating}>No supplier reviews yet</span>;
}
function ProductGallery({item}:{item:Listing}){
  const sources=[...new Set((Array.isArray(item.data.mediaUrls)?item.data.mediaUrls:[]).filter(v=>typeof v==='string'&&!isUploadedVideoUrl(v)).map(imageSource).filter(Boolean))];
  const [active,setActive]=useState(0),[failed,setFailed]=useState<string[]>([]),[copied,setCopied]=useState(false);
  const photos=sources.filter(src=>!failed.includes(src)),index=photos.length?active%photos.length:0,source=photos[index];
  return <section className={css.gallery} aria-label="Product photos">
    <div className={css.mainPhoto}>
      <span className={css.photoPlaceholder}><Package size={52} aria-hidden="true"/>{!source&&<small>Product photo unavailable</small>}</span>
      {source&&<Image key={source} src={source} alt={item.title} fill sizes="(max-width:700px) 92vw,(max-width:1100px) 45vw,360px" unoptimized onError={()=>setFailed(old=>[...old,source])}/>}
      {item.featured&&<span className={css.featured}><Star size={12} fill="currentColor"/>Featured</span>}
      <button className={css.share} type="button" aria-label={copied?'Product link copied':'Copy product link'} onClick={async()=>{try{await navigator.clipboard.writeText(window.location.href);setCopied(true);}catch{setCopied(false);}}}><Share2 size={17}/>{copied&&<span>Copied</span>}</button>
      {photos.length>1&&<><button className={css.previous} type="button" aria-label="Previous product photo" onClick={()=>setActive(index+photos.length-1)}><ChevronLeft size={20}/></button><button className={css.next} type="button" aria-label="Next product photo" onClick={()=>setActive(index+1)}><ChevronRight size={20}/></button><span className={css.photoCount}>{index+1} / {photos.length}</span></>}
    </div>
    {photos.length>1&&<div className={css.thumbnails} aria-label="Choose a product photo">{photos.map((src,i)=><button type="button" key={src} aria-label={`Show product photo ${i+1}`} aria-pressed={i===index} onClick={()=>setActive(i)}><Image src={src} fill sizes="76px" alt="" unoptimized onError={()=>setFailed(old=>old.includes(src)?old:[...old,src])}/></button>)}</div>}
  </section>;
}

export function MaterialActions({item,locale,supplier,similar=[],bulk=false}:{item:Listing;locale:string;supplier?:Supplier;similar?:Listing[];bulk?:boolean}){
  const auth=useMarketplaceAuth(),dialog=useRef<HTMLDialogElement>(null),titleId=useId();
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[phone,setPhone]=useState(''),[error,setError]=useState('');
  useEffect(()=>{if(open)dialog.current?.showModal();},[open]);
  async function reveal(enquire?:()=>void){
    setOpen(true);if(phone)return;setBusy(true);setError('');
    try{const result=await apiRequest<{phone:string}>(`/public/contact-reveals/materials/${encodeURIComponent(item.id)}?locale=${encodeURIComponent(locale)}`,{method:'POST'});setPhone(result.phone);}
    catch(e){if(enquire&&e instanceof ApiClientError&&[401,403,404].includes(e.status)){setOpen(false);enquire();}else setError(e instanceof Error?e.message:'Supplier contact could not be loaded.');}finally{setBusy(false);}
  }
  return <PropertyContact id={item.id} locale={locale} materialTitle={item.title} materialBulk={bulk} actionsClassName={css.actions} renderActions={({enquire,busy:enquiryBusy,canEnquire})=><>
    {canEnquire&&<button type="button" className={css.primary} disabled={enquiryBusy} aria-haspopup="dialog" onClick={enquire}><MessageSquare size={17}/>{bulk?"Bulk enquiry":"Request quote"}</button>}
    {supplier?.hasPhone&&canEnquire&&<button type="button" className={css.secondary} disabled={enquiryBusy||busy} aria-haspopup="dialog" onClick={()=>auth?.session?void reveal(enquire):enquire()}><Phone size={16}/>Contact supplier</button>}
    {open&&<dialog className={css.contactDialog} ref={dialog} aria-labelledby={titleId} onCancel={()=>setOpen(false)} onClick={e=>{if(e.target===e.currentTarget)setOpen(false);}}>
      <header><div><small>Supplier contact</small><h2 id={titleId}>{supplier?.name||'Contact supplier'}</h2></div><button type="button" aria-label="Close supplier contact" onClick={()=>setOpen(false)}><X size={21}/></button></header>
      {busy?<p role="status"><LoaderCircle size={18}/>Loading contact…</p>:phone?<a className={css.phone} href={'tel:'+phone}><Phone size={20}/><bdi>{phone}</bdi></a>:<p role="alert">{error}<button type="button" onClick={()=>void reveal()}>Retry</button></p>}
      <button type="button" className={css.primary} onClick={()=>{setOpen(false);enquire();}}><MessageSquare size={16}/>Send enquiry</button>
      {similar.length>0&&<section><h3>Similar construction materials</h3><HomeRail className={css.materialRail} label="Similar construction materials" stateKey={"contact-materials:"+item.id}>{similar.map(product=><MaterialProductCard key={product.id} item={product} locale={locale}/>)}</HomeRail></section>}
    </dialog>}
  </>}/>;
}
function valueLabel(spec:Spec){
  const v=spec.value;const label=Array.isArray(v)?v.join(', '):typeof v==='boolean'?(v?'Yes':'No'):v&&typeof v==='object'?Object.values(v).join(' – '):String(v??'');
  return label+(spec.unit&&!label.toLowerCase().endsWith(spec.unit.toLowerCase())?' '+spec.unit:'');
}
function OtherSupplier({supplier,locale}:{supplier:Supplier;locale:string}){
  const href=`${localePrefix(locale)}/advertisers/${encodeURIComponent(supplier.id)}`;
  return <article className={css.supplierCard}>
    <Link href={href} className={css.supplierCover} tabIndex={-1} aria-hidden="true"><SupplierCover cover={supplier.cover} fallback={supplier.coverFallback}/>{supplier.featured&&<span className={css.featured}><Star size={12} fill="currentColor"/>Featured</span>}</Link>
    <div className={css.supplierBody}><div className={css.supplierIdentity}><SupplierAvatar supplier={supplier}/><h3><Link href={href}>{supplier.name}</Link>{supplier.verified&&<BadgeCheck size={16} className={css.verified} aria-label="Verified supplier"/>}</h3></div>
      {supplier.location&&<p className={css.location}><MapPin size={15}/>{supplier.location}</p>}<SupplierRating supplier={supplier}/><p className={css.catalogueCount}>{supplier.productCount} published {supplier.productCount===1?'material':'materials'}</p>
      <Link className={css.secondary} href={href}>View supplier<ArrowUpRight size={15}/></Link>
    </div>
  </article>;
}
export function MaterialProductDetails({item,locale}:{item:Listing;locale:string}){
  const [discovery,setDiscovery]=useState<Discovery>(),[failure,setFailure]=useState(''),[attempt,retry]=useState(0);
  useEffect(()=>{const abort=new AbortController();setDiscovery(undefined);setFailure('');apiRequest<Discovery>(`/public/materials/${encodeURIComponent(item.id)}/discovery`,{signal:abort.signal}).then(result=>{if(!abort.signal.aborted)setDiscovery(result);}).catch(e=>{if(!abort.signal.aborted)setFailure(e.message);});return()=>abort.abort();},[item.id,attempt]);
  const d=item.data,supplier=discovery?.supplier,advertiserId=supplier?.id||text(d.advertiserId),brand=text(d.brand);
  const catalogue=useCatalogue("MATERIAL_CATEGORY");
  const category=catalogue.items?.find(entry=>catalogueMatches(entry,text(d.category)))?.label||text(d.categoryLabel)||materialCategories.find(c=>c.value===materialOptionValue(materialCategories,d.category))?.label||'Construction material';
  const unit=text(d.unitLabel)||materialUnits.find(u=>u.value===materialOptionValue(materialUnits,d.unit))?.label||text(d.unit);
  const price=cost(item,locale)||'Price on request',summary=text(d.summary),rich=text(d.descriptionHtml);
  const specs:Spec[]=Array.isArray(d.technicalSpecs)?d.technicalSpecs.filter((s):s is Spec=>Boolean(s&&typeof s==='object'&&typeof s.name==='string')):[];
  const facts=[{name:'Material category',value:category},{name:'Brand',value:brand},{name:'Selling unit',value:unit},{name:'Model / variant',value:text(d.model)||text(d.variant)},{name:'Country',value:countryName(d.countryCode)}].filter(s=>Boolean(s.value));
  return <article className={css.detail} data-material-details="true">
    <div className={css.hero}>
      <ProductGallery item={item}/>
      <div className={css.overview}>
        <div className={css.badges}>{brand&&<span className={css.brand}>{brand}</span>}{supplier?.verified&&<span className={css.verifiedBadge}><BadgeCheck size={14}/>Verified supplier</span>}</div>
        <h1>{item.title}</h1>{summary&&<p className={css.summary}>{summary}</p>}
        {supplier&&<a className={css.reviewLink} href="#material-reviews"><SupplierRating supplier={supplier}/></a>}
        <section className={css.pricePanel} aria-label="Selling price"><small>Selling price</small><div><strong>{price}</strong>{price!=='Price on request'&&unit&&<span>/ {unit}</span>}</div>{typeof d.minimumOrderQuantity==='number'&&<p>Minimum order: {d.minimumOrderQuantity.toLocaleString(locale)}{unit?' '+unit:''}</p>}</section>
        {(typeof d.priceIncludesTax==='boolean'||text(d.availabilityStatus)||item.status==='OUT_OF_STOCK')&&<p>{typeof d.priceIncludesTax==='boolean'?(d.priceIncludesTax?'Tax included. ':'Tax added separately. '):''}{item.status==='OUT_OF_STOCK'?'Out of stock':text(d.availabilityStatus).toLowerCase().replaceAll('_',' ')}</p>}
        <MaterialActions item={item} locale={locale} supplier={supplier} similar={discovery?.similar}/>
        <div className={css.highlights}>{d.deliveryAvailable===true&&<span><Truck size={20}/><span>Delivery<br/><strong>Available</strong></span></span>}<span><MessageSquare size={20}/><span>Bulk requirements<br/><strong>Enquire with supplier</strong></span></span></div>
        <div className={css.tools}><Link href={`${localePrefix(locale)}/materials?mCategory=${encodeURIComponent(text(d.category))}`}>{category}<ArrowRight size={13}/></Link><ReportProblem target="materials" id={item.id} title={item.title}/></div>
      </div>
      <aside className={css.supplierSidebar} aria-label="Supplier information">
        <section className={css.supplierPanel}><h2>Supplier</h2>{supplier?<><div className={css.supplierIdentity}><SupplierAvatar supplier={supplier}/><h3>{supplier.name}{supplier.verified&&<BadgeCheck className={css.verified} size={16} aria-label="Verified supplier"/>}</h3></div>{supplier.location&&<p className={css.location}><MapPin size={15}/>{supplier.location}</p>}<SupplierRating supplier={supplier}/><Link className={css.secondary} href={`${localePrefix(locale)}/advertisers/${encodeURIComponent(supplier.id)}`}>View supplier profile<ArrowRight size={15}/></Link></>:failure?<p role="alert">Supplier details could not be loaded.</p>:<div role="status" aria-label="Loading supplier"><SkeletonLines count={5}/></div>}</section>
        <section className={css.bulkPanel}><h2>Have a large requirement?</h2><p>Include quantity, selling unit, delivery city and required date so this supplier can quote for your project.</p><MaterialActions item={item} locale={locale} supplier={supplier} similar={discovery?.similar} bulk/></section>
      </aside>
    </div>
    <div className={css.information}>
      <div className={css.descriptionColumn}><section className={css.panel} id="material-description"><h2>Product description</h2>{rich?<div className={css.richText} dangerouslySetInnerHTML={{__html:rich}}/>:item.description?<p className={css.plainText}>{item.description}</p>:<p>Contact the supplier for detailed product information.</p>}</section>
        {(text(d.specification)||d.deliveryAvailable===true||typeof d.deliveryRadiusKm==='number')&&<section className={css.panel}><h2>Product &amp; delivery information</h2>{text(d.specification)&&<p className={css.plainText}>{text(d.specification)}</p>}{d.deliveryAvailable===true&&<p><Truck size={17} aria-hidden="true"/>Delivery available{typeof d.deliveryRadiusKm==='number'?` within ${d.deliveryRadiusKm} km`:''}. Confirm delivery charges and timing with the supplier.</p>}</section>}
      </div>
      <section className={css.panel} id="material-specifications"><h2>Key specifications</h2><dl className={css.specs}>{[...specs,...facts.filter(f=>!specs.some(s=>s.name.toLowerCase()===f.name.toLowerCase()))].map((spec,i)=><div key={spec.name+i}><dt>{spec.name}</dt><dd>{valueLabel(spec)}</dd></div>)}</dl></section>
    </div>
    {advertiserId&&<div id="material-reviews" className={css.reviews}><AdvertiserReviews id={advertiserId} locale={locale}/></div>}
    {supplier&&Boolean(discovery?.suppliers.length)&&<details className={css.comparison}><summary>Compare suppliers</summary><p>Compare public supplier information. Request quotes to confirm prices, tax and delivery for the same quantity and selling unit.</p><div role="region" aria-label="Supplier comparison" tabIndex={0}><table><caption>Suppliers with materials in this category</caption><thead><tr><th scope="col">Supplier</th><th scope="col">Location</th><th scope="col">Verification</th><th scope="col">Reviews</th><th scope="col">Published materials</th></tr></thead><tbody>{[supplier,...discovery!.suppliers].map(row=><tr key={row.id}><th scope="row"><Link href={`${localePrefix(locale)}/advertisers/${encodeURIComponent(row.id)}`}>{row.name}</Link></th><td>{row.location||'Not provided'}</td><td>{row.verified?'Verified':'Not verified'}</td><td>{row.reviewCount&&row.rating!=null?`${row.rating} / 5 (${row.reviewCount})`:'No reviews yet'}</td><td>{row.productCount}</td></tr>)}</tbody></table></div></details>}
    <section className={css.section} id="similar-materials"><header><div><span className={css.eyebrow}>For your next project</span><h2>Similar construction materials</h2></div><Link href={`${localePrefix(locale)}/materials?mCategory=${encodeURIComponent(text(d.category))}`}>Browse materials<ArrowRight size={16}/></Link></header>
      {discovery?.similar.length?<HomeRail className={css.materialRail} label="Similar construction materials" stateKey={"similar-materials:"+item.id}>{discovery.similar.map(product=><MaterialProductCard key={product.id} item={product} locale={locale}/>)}</HomeRail>:!discovery&&!failure?<ContentCardSkeletons kind="material" count={3} layout="rail" label="Loading similar materials"/>:<p className={css.empty} role="status">{failure?'Similar materials could not be loaded.':discovery?'No other materials in this category yet.':'Finding similar materials…'}{failure&&<button type="button" onClick={()=>retry(n=>n+1)}>Retry</button>}</p>}
    </section>
    <section className={css.section} id="other-suppliers"><header><div><span className={css.eyebrow}>Explore your options</span><h2>Other suppliers</h2></div><Link href={`${localePrefix(locale)}/materials`}>Explore catalogue<ArrowRight size={16}/></Link></header>{discovery?.suppliers.length?<div className={css.suppliers}>{discovery.suppliers.map(s=><OtherSupplier key={s.id} supplier={s} locale={locale}/>)}</div>:!discovery&&!failure?<ContentCardSkeletons kind="supplier" count={4} columns={4} label="Loading suppliers"/>:<p className={css.empty} role="status">{failure?'Suppliers could not be loaded.':discovery?'More suppliers will appear here when matching materials are published.':'Finding suppliers…'}</p>}</section>
    <MaterialArticles locale={locale} variant="material"/>
  </article>;
}
