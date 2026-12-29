import type {Prisma} from "@prisma/client";
import {articleGuideCollections, articleTopics, type ArticleNavigation} from "@the-property-pillar/contracts";
import {env} from "../config/env.js";
import {prisma} from "../database/prisma.js";

export function publicArticleWhere(tenantId = env.PUBLIC_TENANT_ID, now = new Date()): Prisma.ArticleWhereInput {
  return {tenantId, status: "PUBLISHED", publishedAt: {lte: now}, tenant: {isDemo: false}};
}

export async function articleNavigation(topic?: string): Promise<ArticleNavigation> {
  const groups = await prisma.article.groupBy({by: ["topic", "tags"], where: publicArticleWhere(), _count: {_all: true}});
  return {
    topics: articleTopics.map(value => ({topic: value, count: groups.filter(group => group.topic === value).reduce((sum, group) => sum + group._count._all, 0)})),
    collections: articleGuideCollections.map(collection => ({...collection,
      count: groups.filter(group => (!topic || group.topic === topic) && group.tags.includes(collection.tag)).reduce((sum, group) => sum + group._count._all, 0),
    })),
  };
}
