export function cost(item: {data: Record<string, unknown>}, locale: string) {
  const mode = item.data.pricingType ?? item.data.priceMode;
  if(mode==="ON_REQUEST")return "Price on request";
  const amount = item.data.price ?? (item.data.priceAmount!=null&&item.data.priceUnit?Number(expandPriceAmount(item.data.priceAmount as number,String(item.data.priceUnit) as PriceUnit)):item.data.priceAmount) ?? item.data.indicativePrice ?? item.data.dailyRate ?? item.data.startingPrice;
  const currency = item.data.currency==null?"INR":typeof item.data.currency==="string"?item.data.currency.trim().toUpperCase():"";
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || !listingCurrencyCodes.includes(currency)) return "";
  const formatter=new Intl.NumberFormat(locale === "en" && currency === "INR" ? "en-IN" : locale,{style:"currency",currency});
  const property=typeof item.data.price==="number"||typeof item.data.startingPrice==="number";
  const format=(value:number)=>property?formatCompactPrice(value,currency,locale):formatter.format(value),first=format(amount);
  const maximum=item.data.maxPrice??item.data.maximumPrice;
  let result=mode==="STARTING_FROM"?"From "+first:mode==="NEGOTIABLE"?first+" · Negotiable":first;
  if(mode==="RANGE"||item.data.maximumPrice!=null){if(typeof maximum!=="number"||!Number.isFinite(maximum)||maximum<amount)return "";result=first+" – "+format(maximum);}
  if(["RENT","LEASE"].includes(String(item.data.listingIntent))){const frequency=String(item.data.priceFrequency||"");const period=({Daily:"day",Weekly:"week",Monthly:"month",Quarterly:"quarter",Yearly:"year"} as Record<string,string>)[frequency];if(period)result+=" / "+period;if(item.data.rentalUnit==="Per Bed")result+=" / bed";if(item.data.rentalUnit==="Per Room")result+=" / room";}
  return result;
}

export function compactPropertyPrice(item: {data: Record<string, unknown>}, locale: string) {
  return cost(item,locale);
}
import {formatCompactPrice,expandPriceAmount,listingCurrencyCodes,type PriceUnit} from "@the-property-pillar/contracts";
