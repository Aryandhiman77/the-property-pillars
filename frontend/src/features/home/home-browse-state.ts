import {propertyCategoryCards} from "@the-property-pillar/contracts";
export type PropertyCategoryCounts = Partial<Record<keyof typeof propertyCategoryCards,number>>;
export function populatedPropertyCategories(counts:PropertyCategoryCounts|undefined|null,types?:readonly string[]) {
 return (Object.keys(propertyCategoryCards) as (keyof typeof propertyCategoryCards)[]).filter(key=>
  (!types||propertyCategoryCards[key].some(code=>types.includes(code))) &&
  (counts===undefined || Boolean(counts&&Number.isFinite(counts[key])&&Number(counts[key])>0)));
}
