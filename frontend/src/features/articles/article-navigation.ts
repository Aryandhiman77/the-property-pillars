import {articleTopics, localePrefix, type ArticleNavigation, type ArticleTopic} from "@the-property-pillar/contracts";

export function populatedArticleTopics(navigation: ArticleNavigation | null | undefined, fallback: readonly {topic: string}[] = [], selected?: ArticleTopic) {
  return articleTopics.filter(topic => topic === selected || (navigation ? navigation.topics.some(item => item.topic === topic && item.count > 0) : fallback.some(item => item.topic === topic)));
}

export function articleIndexHref(locale: string, {topic, tag, page = 1}: {topic?: string; tag?: string; page?: number} = {}) {
  const query = new URLSearchParams({...(topic ? {topic} : {}), ...(tag ? {tag} : {}), ...(page > 1 ? {page: String(page)} : {})});
  return `${localePrefix(locale)}/articles${query.size ? "?" + query : ""}`;
}
