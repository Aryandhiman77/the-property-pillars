export function cost(item: {data: Record<string, unknown>}, locale: string) {
  const mode = item.data.pricingType ?? item.data.priceMode;
  if(mode==="ON_REQUEST")return "Price on request";
  const amount = item.data.price ?? item.data.priceAmount ?? item.data.indicativePrice ?? item.data.dailyRate ?? item.data.startingPrice;
  const currency = (typeof item.data.currency === "string" || typeof item.data.currency === "number" ? String(item.data.currency) : "") || "INR";
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 || !/^[A-Z]{3}$/.test(currency)) return "";
  const formatter=new Intl.NumberFormat(locale === "en" && currency === "INR" ? "en-IN" : locale,{style:"currency",currency});
  const property=typeof item.data.price==="number"||typeof item.data.startingPrice==="number";
  const format=(value:number)=>property?formatCompactPrice(value,currency,locale):formatter.format(value),first=format(amount);
  const maximum=item.data.maxPrice??item.data.maximumPrice;
  if((mode==="RANGE"||item.data.maximumPrice!=null)&&typeof maximum==="number"&&Number.isFinite(maximum)&&maximum>=amount)return first+" – "+format(maximum);
  return mode==="STARTING_FROM"?"From "+first:first;
}

export function compactPropertyPrice(item: {data: Record<string, unknown>}, locale: string) {
  return cost(item,locale);
}
import {formatCompactPrice} from "@the-property-pillar/contracts";
