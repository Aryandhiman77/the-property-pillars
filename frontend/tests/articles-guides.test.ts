import assert from "node:assert/strict";
import {test} from "node:test";
import {articleGuideCollections, articleTopics, type ArticleNavigation} from "@the-property-pillar/contracts";
import {articleIndexHref, populatedArticleTopics} from "../src/features/articles/article-navigation";
import {articleCollectionLabels} from "../src/i18n/article-collection-labels";
import {locales} from "../src/i18n/config";

test("only populated topic links appear; explicit existing topic URLs remain usable", () => {
  const navigation: ArticleNavigation = {topics: [{topic: "LOANS", count: 2}, {topic: "NEWS", count: 0}], collections: []};
  assert.deepEqual(populatedArticleTopics(navigation), ["LOANS"]);
  assert.deepEqual(populatedArticleTopics(navigation, [], "TAX_LEGAL"), ["TAX_LEGAL", "LOANS"]);
  assert.deepEqual(populatedArticleTopics(null, [{topic: "HELP_GUIDES"}]), ["HELP_GUIDES"]);
  assert.deepEqual(populatedArticleTopics({topics: [], collections: []}), []);
  assert.deepEqual(articleTopics, ["NEWS", "TAX_LEGAL", "HELP_GUIDES", "INVESTMENT", "LOANS"]);
});
test("collection pagination preserves primary topic and tags without creating new article paths", () => {
  const url = new URL(articleIndexHref("hi", {topic: "HELP_GUIDES", tag: "Construction Guides", page: 2}), "https://example.invalid");
  assert.equal(url.pathname, "/hi/articles");
  assert.equal(url.searchParams.get("topic"), "HELP_GUIDES");
  assert.equal(url.searchParams.get("tag"), "Construction Guides");
  assert.equal(url.searchParams.get("page"), "2");
  assert.equal(articleIndexHref("en"), "/articles");
});
test("future collection navigation has labels in every supported language", () => {
  for (const locale of locales) {
    const labels = articleCollectionLabels(locale);
    assert(labels.title.length);
    for (const collection of articleGuideCollections) assert(labels[collection.code].length);
  }
});
