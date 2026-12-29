import {localePrefix} from "@the-property-pillar/contracts";
const directories=new Set(["properties","materials","dealers","builders","professionals","workers","jobs","projects"]);
/** Presentation/tracking variants resolve to the same search; all functional parameters survive. */
export function directorySeo(section:string,query:Record<string,string|string[]|undefined>,locale:string):{alternates?:{canonical:string};robots?:{index:false;follow:true}}{
  if(!directories.has(section))return {};
  const params=new URLSearchParams();let duplicateVariant=false;
  for(const [key,value]of Object.entries(query)){
    if(value===undefined)continue;
    if(key==="view"||/^utm_/i.test(key)||["gclid","fbclid"].includes(key)||key==="sort"&&value==="match"||key==="page"&&value==="1"){duplicateVariant=true;continue;}
    for(const item of Array.isArray(value)?value:[value])params.append(key,item);
  }
  params.sort();
  return {alternates:{canonical:localePrefix(locale)+"/"+section+(params.size?"?"+params.toString():"")},
    ...(duplicateVariant?{robots:{index:false,follow:true}}:{})};
}
