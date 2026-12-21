const directoryNames:Record<string,readonly string[]>={
 properties:["property","properties"],
 materials:["material","materials","building materials","construction materials"],
 professionals:["professional","professionals"],
 workers:["worker","workers","skilled worker","skilled workers"],
 dealers:["dealer","dealers","property dealer","property dealers"],
 builders:["builder","builders"],
 jobs:["job","jobs","real estate job","real estate jobs"],
 projects:["project","projects","builder project","builder projects"],
};

/** A standalone "in" separates the requested item from one or more locations. */
export function parseLocationSearch(text:string,directory=""){
 if(text.length>160)return null;
 const match=text.trim().match(/^(.+)\s+in\s+(.+)$/i);
 if(!match)return null;
 const locations=match[2]!.split(/\s*,\s*|\s+and\s+|\s*&\s*/i).map(value=>value.trim()).filter(Boolean);
 if(!locations.length||locations.length>8||locations.some(value=>value.length>120||!/[\p{Letter}\p{Number}]/u.test(value)))return null;
 const prefix=match[1]!.trim().replace(/\s+/g," ");
 const keyword=directoryNames[directory]?.some(name=>name===prefix.toLowerCase())?"":prefix;
 return {keyword,locations:locations.filter((value,index)=>locations.findIndex(other=>other.toLowerCase()===value.toLowerCase())===index)};
}

/** Explicit location controls take precedence over locations written in free text. */
export function normalizeLocationSearchInput(input:unknown,directory:string):unknown{
 if(!input||typeof input!=="object"||Array.isArray(input))return input;
 const query=input as Record<string,unknown>;
 if(typeof query.q!=="string")return input;
 const parsed=parseLocationSearch(query.q,directory);
 if(!parsed)return input;
 if(["place","city","state","locality","location"].some(key=>{
  const value=query[key];
  return Array.isArray(value)?value.length>0:typeof value==="string"&&Boolean(value.trim());
 }))return input;
 return {...query,q:parsed.keyword||undefined,place:parsed.locations.map(value=>JSON.stringify({
  kind:"city",value,...(typeof query.country==="string"&&query.country?{country:query.country}:{}),
 }))};
}

export function normalizeLocationSearchParams(params:URLSearchParams,directory:string){
 const input:Record<string,unknown>={};
 for(const key of new Set(params.keys())){
  const values=params.getAll(key);
  input[key]=values.length>1?values:values[0];
 }
 const normalized=normalizeLocationSearchInput(input,directory);
 if(normalized===input)return params;
 const query=normalized as Record<string,unknown>,result=new URLSearchParams(params);
 result.delete("q");
 if(typeof query.q==="string")result.set("q",query.q);
 result.delete("place");
 for(const place of Array.isArray(query.place)?query.place:query.place?[query.place]:[])result.append("place",String(place));
 for(const key of ["nearCity","nearCounty","nearState","nearCountry","nearArea"])result.delete(key);
 return result;
}
