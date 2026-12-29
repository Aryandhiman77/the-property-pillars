import {Suspense} from "react";
import {ContentCardSkeletons} from "@/components/ui/content-skeleton";
import Link from "next/link";
import {notFound} from "next/navigation";
import {getTranslations, setRequestLocale} from "next-intl/server";
import {articleTopics, articleGuideCollections, type ArticleNavigation, type ArticleTopic} from "@the-property-pillar/contracts";
import {isAppLocale} from "@/i18n/config";
import {MarketplaceBreadcrumbs, MarketplaceShell} from "@/features/marketplace/marketplace-shell";
import {ArticleCard} from "@/features/articles/article-cards";
import {publicArticleRequest} from "@/features/articles/article-api";
import type {ArticleCardData} from "@/features/articles/types";
import {articleIndexHref, populatedArticleTopics} from "@/features/articles/article-navigation";
import styles from "@/features/articles/articles.module.css";
import home from "@/features/home/home-sections.module.css";

export const dynamic = "force-dynamic";

export default async function ArticlesIndex({params, searchParams}: {
  params: Promise<{locale: string}>;
  searchParams: Promise<{page?: string; topic?: string; tag?: string}>;
}) {
  const {locale} = await params;
  if (!isAppLocale(locale)) notFound();
  setRequestLocale(locale);
  const query = await searchParams;
  const page = Math.max(1, Math.min(1000, Number.parseInt(query.page ?? "1", 10) || 1));
  const topic = articleTopics.find((option) => option === query.topic);
  const tag = typeof query.tag === "string" && query.tag.trim().length <= 45 ? query.tag.trim() || undefined : undefined;
  const t = await getTranslations("Articles");
  return <MarketplaceShell>
    <MarketplaceBreadcrumbs locale={locale} current={t("title")} />
    <header className={styles.indexHeading}><h1>{t("title")}</h1><p>{t("description")}</p></header>
    <Suspense key={page + ":" + topic + ":" + tag} fallback={<ContentCardSkeletons kind="article" layout="grid" label={t("title")} count={6}/>}>
      <ArticleResults locale={locale} topic={topic} tag={tag} page={page}/>
    </Suspense>
  </MarketplaceShell>;
}

async function ArticleResults({locale, topic, tag, page}: {locale: string; topic?: ArticleTopic; tag?: string; page: number}) {
  const [t, topics, guides, feed, navigation] = await Promise.all([
    getTranslations("Articles"), getTranslations("HomeDiscovery"), getTranslations("ArticleCollections"),
    publicArticleRequest<{items: ArticleCardData[]; total: number}>("?" + new URLSearchParams({locale, page: String(page), ...(topic ? {topic} : {}), ...(tag ? {tag} : {})})).catch(() => null),
    publicArticleRequest<ArticleNavigation>("/navigation/facets" + (topic ? "?topic=" + topic : "")).catch(() => null),
  ]);
  const availableTopics = populatedArticleTopics(navigation, feed?.items, topic);
  const collections = articleGuideCollections.filter(collection => navigation ? navigation.collections.some(item => item.code === collection.code && item.count > 0) : feed?.items.some(article => article.tags.includes(collection.tag)));
  const pageHref = (number: number) => articleIndexHref(locale, {topic, tag, page: number});
  return <>
    <nav className={home.articleTabs} aria-label={t("title")}>
      <Link href={articleIndexHref(locale)} aria-current={!topic && !tag ? "page" : undefined}>{t("viewAll")}</Link>
      {availableTopics.map(option => <Link key={option} href={articleIndexHref(locale, {topic: option})} aria-current={option === topic && !tag ? "page" : undefined}>{topics(option)}</Link>)}
    </nav>
    {collections.length > 0 && <nav className={home.articleTabs} aria-label={guides("title")}>
      {collections.map(collection => <Link key={collection.code} href={articleIndexHref(locale, {topic, tag: collection.tag})} aria-current={collection.tag === tag ? "page" : undefined}>{guides(collection.code)}</Link>)}
    </nav>}
    {!feed ? <p role="status">{t("actionFailed")}</p> : feed.items.length ?
      <div className={styles.indexGrid}>{feed.items.map((article) => <ArticleCard key={article.id} article={article} locale={locale} compact />)}</div> :
      <p>{t("empty")}</p>}
    {feed && feed.total > 12 && <nav className={styles.pagination} aria-label={t("title")}>
      {page > 1 && <Link className="market-text-link" href={pageHref(page - 1)}>{t("previous")}</Link>}
      {page * 12 < feed.total && <Link className="market-text-link" href={pageHref(page + 1)}>{t("nextPage")}</Link>}
    </nav>}
  </>;
}
