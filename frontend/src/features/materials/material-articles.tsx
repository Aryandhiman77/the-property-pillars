"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import {ArticleCard} from '@/features/articles/article-cards';
import type {ArticleCardData} from '@/features/articles/types';
import {useListingQuery} from '@/features/marketplace/use-listing-query';
import {apiRequest} from '@/lib/api/client';
import css from './supplier-profile.module.css';

export function MaterialArticles({locale}:{locale:string}){
 const path='/public/articles?'+new URLSearchParams({locale,limit:'4',topic:'HELP_GUIDES'});
 const result=useListingQuery<{items:ArticleCardData[]}>(path,{load:async()=>{
  const response=await apiRequest<{items:ArticleCardData[]}>(path);
  return response.items.length?response:apiRequest<{items:ArticleCardData[]}>('/public/articles?'+new URLSearchParams({locale,limit:'4'}));
 }});
 return <section className={css.similar} id="supplier-articles" aria-labelledby="supplier-articles-heading"><header><div><h2 id="supplier-articles-heading">Articles &amp; guides</h2><p>Ideas and advice for choosing construction materials and planning your project.</p></div><Link href={`${localePrefix(locale)}/articles`}>View all articles<ArrowRight size={17}/></Link></header>
  {result.data?.items.length?<div className={css.articles}>{result.data.items.map(article=><ArticleCard key={article.id} article={article} locale={locale} compact/>)}</div>:<p role="status">{result.error?'Articles could not be loaded.':result.data?'New guides will appear here when published.':'Loading articles…'} <Link href={`${localePrefix(locale)}/articles`}>Browse articles</Link></p>}
 </section>;
}
