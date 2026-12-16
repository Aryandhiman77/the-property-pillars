import {findDeliveryCities,searchDeliveryCities} from "./delivery-cities.js";

const key=(value:string)=>value.normalize("NFKD").replace(/\p{Mark}/gu,"").toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu," ").trim();
/** Postal city names and catalogue administrative names share one discovery scope. */
export function discoveryCityNames(value:string,country?:string,state?:string) {
  const base=value.trim().replace(/\s+(?:cantt\.?|cantonment|sadar|city)$/i,"");
  const names=[value.trim()];
  for(const term of [...new Set([value.trim(),base])]) {
    const candidates=[...findDeliveryCities(term,country,state),...(country?searchDeliveryCities(country,term):[])];
    for(const city of candidates) {
      if(state&&key(city.region)!==key(state))continue;
      const name=key(city.name),query=key(term);
      // An alias search can return unrelated named towns: do not include those.
      if(name!==query) {
        if(!name.startsWith(query+" "))continue;
        const suffix=name.slice(query.length).trim();
        if(!/^(?:(?:sadar|cantt|cantonment|city|urban|rural|central|east|west|north|south|eastern|western|northern|southern)\s*)+$/.test(suffix))continue;
      }
      names.push(city.name);
    }
  }
  return [...new Set(names.flatMap(name=>[name,name.normalize("NFKD").replace(/\p{Mark}/gu,"")]))].filter(Boolean).slice(0,24);
}
