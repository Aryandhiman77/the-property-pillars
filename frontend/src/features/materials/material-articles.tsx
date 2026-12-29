"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import {ArticleCard} from '@/features/articles/article-cards';
import type {ArticleCardData} from '@/features/articles/types';
import {useListingQuery} from '@/features/marketplace/use-listing-query';
import {apiRequest} from '@/lib/api/client';
import css from './supplier-profile.module.css';
import materialCss from './product-details.module.css';

export function MaterialArticles({locale,variant="supplier"}:{locale:string;variant?:"supplier"|"material"}){
 const path='/public/articles?'+new URLSearchParams({locale,limit:'4',topic:'HELP_GUIDES'});
 const result=useListingQuery<{items:ArticleCardData[]}>(path,{load:async()=>{
  const response=await apiRequest<{items:ArticleCardData[]}>(path);
  return response.items.length?response:apiRequest<{items:ArticleCardData[]}>('/public/articles?'+new URLSearchParams({locale,limit:'4'}));
 }});
 if(!result.data?.items.length)return null;
 const styles=variant==="material"?materialCss:css,id=variant==="material"?"material-articles":"supplier-articles";
 return <section className={variant==="material"?materialCss.section:css.similar} id={id} aria-labelledby={id+"-heading"}><header><div>{variant==="material"&&<span className={materialCss.eyebrow}>Ideas &amp; advice</span>}<h2 id={id+"-heading"}>Articles &amp; guides</h2>{variant==="supplier"&&<p>Ideas and advice for choosing construction materials and planning your project.</p>}</div><Link href={`${localePrefix(locale)}/articles`}>View all articles<ArrowRight size={17}/></Link></header>
  <div className={styles.articles}>{result.data.items.map(article=><ArticleCard key={article.id} article={article} locale={locale} compact/>)}</div>
 </section>;
}
