import {finiteValue} from "./data-values.js";
export const priceUnits = [
  {value:"UNIT",label:"Units",scale:1},
  {value:"THOUSAND",label:"Thousand",scale:1_000},
  {value:"LAKH",label:"Lakh",scale:100_000},
  {value:"CRORE",label:"Cr",scale:10_000_000},
  {value:"MILLION",label:"Million",scale:1_000_000},
  {value:"BILLION",label:"Billion",scale:1_000_000_000},
] as const;
export type PriceUnit=typeof priceUnits[number]["value"];
export const priceUnitScale=(unit:PriceUnit)=>priceUnits.find(option=>option.value===unit)?.scale??NaN;
export function priceParts(value:unknown,currency="INR"):{amount:number;unit:PriceUnit} {
  const amount=finiteValue(value)??0;
  const unit:PriceUnit=currency==="INR"?(amount>=10_000_000?"CRORE":amount>=100_000?"LAKH":amount>=1_000?"THOUSAND":"UNIT"):
    amount>=1_000_000_000?"BILLION":amount>=1_000_000?"MILLION":amount>=1_000?"THOUSAND":"UNIT";
  return {amount:amount/priceUnitScale(unit),unit};
}
export function expandPriceAmount(amount:string|number,unit:PriceUnit):string {
  const numeric=finiteValue(amount);if(numeric===undefined)return "";
  const value=numeric*priceUnitScale(unit);
  return Number.isFinite(value)&&value>=0?String(Number(value.toFixed(4))):"";
}
export function currencySymbol(currency="INR",locale="en") {
  if(!/^[A-Z]{3}$/.test(currency))return "";
  try{return new Intl.NumberFormat(locale,{style:"currency",currency}).formatToParts(0).find(part=>part.type==="currency")?.value||currency;}catch{return "";}
}
export function formatCompactPrice(value:unknown,currency="INR",locale="en") {
  const numeric=finiteValue(value);if(numeric===undefined||numeric<0||!/^[A-Z]{3}$/.test(currency))return "";
  const {amount,unit}=priceParts(value,currency),label={UNIT:"",THOUSAND:"K",LAKH:"Lakh",CRORE:"Cr",MILLION:"M",BILLION:"B"}[unit];
  const number=new Intl.NumberFormat(locale==="en"&&currency==="INR"?"en-IN":locale,{maximumFractionDigits:2}).format(amount);
  return currencySymbol(currency,locale)+number+(label?" "+label:"");
}
/** Canonical numeric fields stay queryable; amount/unit/text are also stored for display and exports. */
export function priceAmountMetadata(data:Record<string,unknown>,keys:readonly string[]=["price","maxPrice"]) {
  const result:Record<string,number|string|null>={},currency=typeof data.currency==="string"?data.currency:"INR";
  for(const key of keys){
    const value=data[key],number=finiteValue(value),valid=number!==undefined&&number>=0;
    const parts=valid?priceParts(value,currency):null;
    result[key+"Amount"]=parts?.amount??null;result[key+"Unit"]=parts?.unit??null;
    result[key+"Display"]=parts?formatCompactPrice(value,currency):null;
  }
  return result;
}
