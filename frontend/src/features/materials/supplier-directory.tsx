"use client";
import {useEffect,useState} from 'react';
import {Search} from 'lucide-react';
import {useListingQuery} from '@/features/marketplace/use-listing-query';
import {listingPage,updateListingSearch,useListingSearch} from '@/features/marketplace/use-listing-search';
import {SupplierCard} from './supplier-profile';
import type {SimilarSupplier} from './supplier-types';
import css from './supplier-profile.module.css';
import {ContentCardSkeletons} from '@/components/ui/content-skeleton';
export function MaterialSupplierDirectory({locale}:{locale:string}){
 const search=useListingSearch(),query=(search.get('q')??'').slice(0,120),page=listingPage(search.get('page'));
 const [keyword,setKeyword]=useState(query),[attempt,retry]=useState(0);
 useEffect(()=>{const timer=setTimeout(()=>setKeyword(query),250);return()=>clearTimeout(timer);},[query]);
 const result=useListingQuery<{items:SimilarSupplier[];total:number;pageSize:number}>('/public/materials/suppliers?'+new URLSearchParams({q:keyword,page:String(page)}),{retry:attempt});
 const data=result.data,error=!data?result.error?.message:'';
 const setQuery=(value:string)=>updateListingSearch({q:value,page:''});
 const setPage=(value:number)=>updateListingSearch({page:value>1?String(value):''},true);
 return <div className={css.page}><header className={css.directoryHeader}><div><h1>Construction material suppliers</h1><p>Explore supplier profiles, construction materials and public customer reviews.</p></div><label><Search size={18}/><input type="search" aria-label="Search suppliers" placeholder="Search supplier or location" maxLength={120} value={query} onChange={e=>setQuery(e.target.value)}/></label></header>
 {error?<p role="alert">{error}<button type="button" onClick={()=>retry(n=>n+1)}>Retry suppliers</button></p>:!data?<ContentCardSkeletons kind="supplier" count={8} columns={4} className={css.supplierSkeleton} label="Loading suppliers"/>:<><p role="status">{data.total.toLocaleString(locale)} {data.total===1?'supplier':'suppliers'}</p><div className={css.supplierGrid}>{data.items.map(supplier=><SupplierCard key={supplier.id} supplier={supplier} locale={locale}/>)}</div>{!data.items.length&&<p>No matching suppliers found.</p>}{data.total>data.pageSize&&<nav className={css.pagination} aria-label="Supplier pages"><button type="button" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {Math.ceil(data.total/data.pageSize)}</span><button type="button" disabled={page*data.pageSize>=data.total} onClick={()=>setPage(page+1)}>Next</button></nav>}</>}
 </div>;
}
