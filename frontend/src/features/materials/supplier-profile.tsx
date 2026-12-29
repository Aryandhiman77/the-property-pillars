"use client";
import {localePrefix} from "@the-property-pillar/contracts";
import Image from 'next/image';
import Link from 'next/link';
import {memo,useEffect,useState} from 'react';
import {ArrowRight,BadgeCheck,CalendarDays,FileCheck2,Heart,MapPin,MessageCircle,Package,Share2,ShieldCheck,ShoppingBag,Star,Store,Truck,Globe} from 'lucide-react';
import type {Profile} from '@/features/marketplace/advertiser-profile';
import type {Listing} from '@/features/marketplace/directory';
import {AdvertiserReviews} from '@/features/marketplace/advertiser-reviews';
import {PropertyContact} from '@/features/marketplace/property-contact';
import {ReportProblem} from '@/features/marketplace/property-report';
import {useListingQuery} from '@/features/marketplace/use-listing-query';
import {listingPage,updateListingSearch,useListingSearch} from '@/features/marketplace/use-listing-search';
import {imageSource,safeHttpUrl} from '@/lib/image-source';
import {cost} from '@/features/marketplace/listing-price';
import {MaterialActions,type Supplier} from './product-details';
import {MaterialCategoryGrid} from './material-category-grid';
import {MaterialArticles} from './material-articles';
import {ContentCardSkeletons,CategorySkeletons} from '@/components/ui/content-skeleton';
import {SupplierCover} from './supplier-cover';
import type {SupplierDetails,SimilarSupplier} from './supplier-types';
import css from './supplier-profile.module.css';

function AccountLogo({name,logo}:{name:string;logo?:string|null}){
 const [bad,setBad]=useState(false),src=imageSource(logo);
 return <span className={css.logo}>{src&&!bad?<Image src={src} fill sizes="90px" unoptimized alt={`${name} account logo`} onError={()=>setBad(true)}/>:<Store size={30} aria-hidden="true"/>}</span>;
}
const SupplierProduct=memo(function SupplierProduct({item,locale}:{item:Listing;locale:string}){
 const [failed,setFailed]=useState(false),photo=Array.isArray(item.data.mediaUrls)?item.data.mediaUrls.map(imageSource).find(Boolean):undefined,unit=typeof item.data.unitLabel==='string'?item.data.unitLabel:'';
 const stock=item.status==='OUT_OF_STOCK'?'Out of stock':item.data.availabilityStatus==='IN_STOCK'?'In stock':item.data.availabilityStatus==='LIMITED_STOCK'?'Limited stock':'';
 return <Link href={`${localePrefix(locale)}/materials/${encodeURIComponent(item.id)}`} className={css.product} data-listing-id={item.id} aria-label={`View ${item.title}`}>
  <span className={css.productPhoto}>{photo&&!failed?<Image src={photo} fill sizes="80px" alt={item.title} unoptimized onError={()=>setFailed(true)}/>:<Package size={27}/>}</span>
  <span className={css.productCopy}><strong>{item.title}</strong><span className={css.productPrice}>{cost(item,locale)||'Price on request'}{unit&&<small>/ {unit}</small>}</span>{stock&&<small className={css.stock} data-out={stock==='Out of stock'||undefined}>{stock}</small>}</span>
 </Link>;
});
export const SupplierCard=memo(function SupplierCard({supplier:s,locale}:{supplier:SimilarSupplier;locale:string}){
 return <article className={css.supplierCard} data-listing-id={s.id}>
  <Link className={css.cardCover} href={`${localePrefix(locale)}/advertisers/${s.id}`} tabIndex={-1} aria-hidden="true"><SupplierCover cover={s.cover} fallback={s.coverFallback}/></Link>
  <div className={css.cardIdentity}><AccountLogo name={s.name} logo={s.logo}/><div><h3><Link href={`${localePrefix(locale)}/advertisers/${s.id}`}>{s.name}</Link>{s.verified&&<BadgeCheck size={15} className={css.verified} aria-label="Verified supplier"/>}</h3>{s.location&&<p><MapPin size={12}/>{s.location}</p>}</div></div>
  <p className={css.cardAbout}>{s.about||`Explore ${s.productCount} published construction ${s.productCount===1?'material':'materials'} from ${s.name}.`}</p>
  <dl className={css.cardStats}><div><dd>{s.productCount.toLocaleString(locale)}</dd><dt>Products</dt></div><div><dd><Star size={12} fill="currentColor"/>{s.rating?.toFixed(1)??'—'}</dd><dt>Rating</dt></div><div><dd>{s.completedOrders.toLocaleString(locale)}</dd><dt>Completed orders</dt></div></dl>
  <div className={css.tags}>{s.categories.map(category=><span key={category}>{category}</span>)}</div>
  <div className={css.cardActions}><Link className={css.primary} href={`${localePrefix(locale)}/advertisers/${s.id}`}>View profile</Link><PropertyContact id={s.materialId} materialTitle={s.materialTitle} locale={locale} actionsClassName={css.inlineAction} renderActions={({enquire,busy,canEnquire})=>canEnquire&&<button type="button" className={css.secondary} disabled={busy} onClick={enquire}><MessageCircle size={13}/>Send enquiry</button>}/></div>
 </article>;
});

export function MaterialSupplierProfile({id,locale,profile}:{id:string;locale:string;profile:Profile}){
 const p={...profile,brands:profile.brands??[]};
 const search=useListingSearch(),page=listingPage(search.get('productsPage')),expanded=search.get('products')==='all';
 const [failure,setFailure]=useState(''),[attempt,retry]=useState(0),[active,setActive]=useState('supplier-overview'),[saved,setSaved]=useState(false),[copied,setCopied]=useState(false),[selected,setSelected]=useState('');
 const detailResult=useListingQuery<SupplierDetails>(`/public/materials/suppliers/${encodeURIComponent(id)}`,{retry:attempt});
 const productResult=useListingQuery<{items:Listing[];total:number;pageSize:number}>('/public/materials/search?'+new URLSearchParams({advertiser:id,page:String(page)}),{retry:attempt});
 const details=detailResult.data,products=productResult.data,error=failure||detailResult.error?.message||productResult.error?.message;
 const setPage=(value:number)=>updateListingSearch({products:'all',productsPage:value>1?String(value):''},true);
 const toggleProducts=()=>updateListingSearch({products:expanded?'':'all',productsPage:''});
 useEffect(()=>{try{const ids=JSON.parse(localStorage.getItem('tpp-saved-suppliers')||'[]');setSaved(Array.isArray(ids)&&ids.includes(id));}catch{setSaved(false);}},[id]);
 const location=[...new Set([...p.localities,...p.cities])].filter(Boolean),rating=details?.rating,year=p.establishedYear||new Date(p.memberSince).getFullYear();
 const chosen=products?.items.find(product=>product.id===selected)||products?.items.find(product=>product.id===p.contact.id)||products?.items[0];
 const supplier:Supplier={id,name:p.name,logo:p.logo??null,cover:p.cover??null,location:location.join(', '),verified:p.verified,featured:p.featured,rating:rating??null,reviewCount:details?.reviewCount??0,productCount:p.total,materialId:chosen?.id??'',materialTitle:chosen?.title??'',hasPhone:p.contact.phone};
 const whatsapp=p.whatsappUrl&&/^https:\/\/wa\.me\/\d{7,15}$/.test(p.whatsappUrl)?p.whatsappUrl:undefined,website=safeHttpUrl(p.website),map=safeHttpUrl(p.office?.mapUrl)||(p.office?.address?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.office.address):'');
 const featured=products?.items.filter(item=>item.featured||item.data.featured),visible=expanded?products?.items:featured?.length?featured.slice(0,4):products?.items.slice(0,4);
 function bookmark(){try{const old=JSON.parse(localStorage.getItem('tpp-saved-suppliers')||'[]'),ids=Array.isArray(old)?old.filter((value:unknown)=>typeof value==='string'):[];localStorage.setItem('tpp-saved-suppliers',JSON.stringify(saved?ids.filter(value=>value!==id):[...new Set([...ids,id])]));setSaved(!saved);}catch{setFailure('Could not save this supplier on this device.');}}
 const delivery=details?.delivery===true?'Available':details?.delivery===false?'Not offered':'On request';
 return <div className={css.page} data-supplier-profile="true">
  <header className={css.banner}>
   <SupplierCover cover={p.cover} fallback={Array.isArray(chosen?.data.mediaUrls)?chosen.data.mediaUrls.map(imageSource).find(Boolean):undefined} sizes="(max-width:700px) 100vw,1200px"/><span className={css.bannerShade}/>
   <div className={css.bannerIdentity}><AccountLogo name={p.name} logo={p.logo}/><div><h1>{p.name}{p.verified&&<BadgeCheck size={21} aria-label="Verified supplier"/>}</h1><p className={css.tagline}>Construction materials for your next project.</p><div className={css.bannerMeta}>{location.length>0&&<span><MapPin size={13}/>{location.slice(0,2).join(', ')}</span>}<span><CalendarDays size={13}/>{p.establishedYear?'Since':'Member since'} {year}</span>{p.verified&&<span><ShieldCheck size={13}/>Verified supplier</span>}</div><div className={css.bannerMetrics}><a href="#supplier-reviews"><Star size={14} fill="currentColor"/>{rating!=null?<><strong>{rating.toFixed(1)}</strong> ({details?.reviewCount} reviews)</>:'No reviews yet'}</a><span><ShoppingBag size={14}/><strong>{details?.completedOrders??0}</strong> Completed orders</span>{details?.delivery===true&&<span><Truck size={14}/>Delivery available</span>}</div></div></div>
   <div className={css.bannerActions}><button type="button" aria-pressed={saved} title="Save supplier on this device" onClick={bookmark}><Heart size={13} fill={saved?'currentColor':'none'}/>{saved?'Saved supplier':'Save supplier'}</button><button type="button" aria-label={copied?'Supplier link copied':'Share supplier'} title={copied?'Link copied':'Share supplier'} onClick={async()=>{try{await navigator.clipboard.writeText(window.location.href);setCopied(true);}catch{setFailure('Copy the page address to share this supplier.');}}}><Share2 size={14}/></button></div>
  </header>
  <nav className={css.navigation} aria-label="Supplier sections">{[['supplier-overview','Overview'],['supplier-products',`Products (${p.total})`],['supplier-reviews',`Reviews (${details?.reviewCount??0})`],['supplier-reviews','Ratings'],['supplier-policies','Policies'],['supplier-contact','Contact']].map(([anchor,label])=><a key={label} href={'#'+anchor} aria-current={active===label?'location':undefined} data-active={active===label||active==='supplier-overview'&&label==='Overview'||undefined} onClick={()=>setActive(label)}>{label}</a>)}</nav>
  {error&&<p className={css.notice} role="alert">{error}<button type="button" onClick={()=>{setFailure('');retry(n=>n+1);}}>Retry supplier details</button></p>}
  <div className={css.layout} id="supplier-overview"><div className={css.main}>
   <div className={css.metrics}>{[{Icon:Package,value:p.total.toLocaleString(locale),label:'Products'},{Icon:ShoppingBag,value:details?details.completedOrders.toLocaleString(locale):'—',label:'Completed orders'},{Icon:Star,value:rating!=null?rating.toFixed(1)+'/5':'—',label:'Supplier rating'},{Icon:Truck,value:delivery,label:'Delivery'}].map(({Icon,value,label})=><div key={label}><span><Icon size={23}/></span><div><strong>{value}</strong><small>{label}</small></div></div>)}</div>
   <section className={css.panel}><h2>About {p.name}</h2><div className={css.aboutLayout}><div>{p.about?<p className={css.about}>{p.about}</p>:<p>Explore the supplier’s construction materials and contact them for product information.</p>}{p.brands?.length>0&&<p className={css.brands}><strong>Brands supplied:</strong> {p.brands.join(', ')}</p>}</div><dl className={css.businessFacts}><div><CalendarDays size={14}/><dt>{p.establishedYear?'Established':'Member since'}:</dt><dd>{year}</dd></div>{details?.businessType&&<div><Store size={14}/><dt>Business type:</dt><dd>{details.businessType}</dd></div>}{location.length>0&&<div><MapPin size={14}/><dt>Service areas:</dt><dd>{location.join(', ')}</dd></div>}{website&&<div><Globe size={14}/><dt>Website:</dt><dd><a href={website} target="_blank" rel="noopener noreferrer">Visit website</a></dd></div>}</dl></div></section>
   <section className={css.panel} id="supplier-categories"><header><h2>Materials we supply</h2><Link href={`${localePrefix(locale)}/materials?mSupplier=${encodeURIComponent(id)}`}>View all categories<ArrowRight size={12}/></Link></header>{details?.categories.length?<MaterialCategoryGrid categories={details.categories} compact locale={locale} advertiser={id}/>:details?<p>Categories will appear with published products.</p>:detailResult.error?<p role="alert">Supply categories could not be loaded.</p>:<CategorySkeletons/>}</section>
   <section className={css.panel} id="supplier-products"><header><h2>{featured?.length?'Featured products':'Products'}</h2><button type="button" onClick={toggleProducts}>{expanded?'Show featured selection':`View all products (${p.total})`}<ArrowRight size={12}/></button></header>{visible?<div className={css.products}>{visible.map(product=><SupplierProduct key={product.id} item={product} locale={locale}/>)}</div>:productResult.error?<p role="alert">Supplier products could not be loaded.</p>:<ContentCardSkeletons kind="catalogue" count={4} columns={4} className={css.catalogueSkeleton} label="Loading supplier products"/>}{expanded&&products&&products.total>products.pageSize&&<nav className={css.pagination} aria-label="Supplier product pages"><button type="button" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {Math.ceil(products.total/products.pageSize)}</span><button type="button" disabled={page*products.pageSize>=products.total} onClick={()=>setPage(page+1)}>Next</button></nav>}</section>
  </div><aside className={css.sidebar}>
   <section className={css.contact} id="supplier-contact"><h2>Get in touch</h2><p>Enquire for best prices, bulk supply or project requirements.</p>{chosen?<>{products!.items.length>1&&<label className={css.choose}>Enquire about<select aria-label="Material to enquire about" value={chosen.id} onChange={e=>setSelected(e.target.value)}>{products!.items.map(product=><option key={product.id} value={product.id}>{product.title}</option>)}</select></label>}<div className={css.contactActions}><MaterialActions item={chosen} locale={locale} supplier={supplier}/></div></>:<p>No product is available for a new enquiry.</p>}{whatsapp&&<a className={css.secondary} href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={15}/>Chat on WhatsApp</a>}</section>
   <section className={css.panel}><h2>Business address</h2><address className={css.address}><MapPin size={16}/><span>{p.office?.address||location.join(', ')||'Address not shared'}{map&&<a href={map} target="_blank" rel="noopener noreferrer">View on Google Maps<ArrowRight size={11}/></a>}</span></address></section>
   <section className={css.panel}><h2>Certifications &amp; compliance</h2><div className={css.compliance}><FileCheck2 size={25}/><span>{details?.documentCount?<><strong>Business documents</strong>{details.documentCount} submitted</>:<><strong>Business verification</strong>{p.verified?'Verified supplier':'Not verified'}</>}</span></div></section>
   <section className={css.trust} data-verified={p.verified||undefined}>{p.verified?<ShieldCheck size={31}/>:<Store size={29}/>}<div><strong>{p.verified?'Trusted & verified supplier':'Construction material supplier'}</strong><p>{p.verified?'Business details verified by The Property Pillar.':'Browse the catalogue and connect directly with the supplier.'}</p></div></section>
   <section className={css.panel} id="supplier-policies"><h2>Delivery &amp; policies</h2><p>Delivery: <strong>{delivery}</strong>{details?.delivery&&details.deliveryRadius!=null?` within ${details.deliveryRadius} km`:''}.</p><p>Ask the supplier about delivery charges, payment and return terms when enquiring.</p></section>
  </aside></div>
  <div className={css.reviewSection} id="supplier-reviews"><AdvertiserReviews id={id} locale={locale}/></div>
  <div className={css.report}><ReportProblem target="advertisers" id={id} title={p.name}/></div>
  <section className={css.similar} aria-labelledby="similar-suppliers-heading"><header><div><h2 id="similar-suppliers-heading">Similar suppliers</h2><p>Explore other construction material suppliers and their published products.</p></div><Link href={`${localePrefix(locale)}/materials/suppliers`}>View all suppliers<ArrowRight size={17}/></Link></header>{details?.similar.length?<div className={css.supplierGrid}>{details.similar.map(s=><SupplierCard key={s.id} supplier={s} locale={locale}/>)}</div>:details?<p>No other suppliers have published materials yet.</p>:detailResult.error?<p role="alert">Similar suppliers could not be loaded.</p>:<ContentCardSkeletons kind="supplier" count={4} columns={4} className={css.supplierSkeleton} label="Loading similar suppliers"/>}</section>
  <MaterialArticles locale={locale}/>
 </div>;
}
