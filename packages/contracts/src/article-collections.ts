// Secondary editorial collections use the existing tags field. Primary topic IDs
// and article slugs remain unchanged; nothing is assigned from an article title.
export const articleGuideCollections = [
  {code: "BUYING_GUIDES", tag: "Buying Guides"},
  {code: "SELLING_GUIDES", tag: "Selling Guides"},
  {code: "RENTING_GUIDES", tag: "Renting Guides"},
  {code: "CONSTRUCTION_GUIDES", tag: "Construction Guides"},
  {code: "INTERIOR_DESIGN_GUIDES", tag: "Interior Design Guides"},
  {code: "PROPERTY_MAINTENANCE", tag: "Property Maintenance"},
  {code: "MARKET_INSIGHTS", tag: "Market Insights"},
] as const;
export type ArticleGuideCode = typeof articleGuideCollections[number]["code"];
export type ArticleNavigation = {
  topics: {topic: string; count: number}[];
  collections: {code: ArticleGuideCode; tag: string; count: number}[];
};

export function setArticleGuideCollection(tags: readonly string[], code: ArticleGuideCode, selected: boolean) {
  const collection = articleGuideCollections.find(item => item.code === code)!;
  if (selected) return tags.includes(collection.tag) ? [...tags] : [...tags, collection.tag];
  return tags.filter(tag => tag !== collection.tag);
}
