import {findDeliveryCities,searchDeliveryCities,getDeliveryCity} from "./delivery-cities.js";

const key=(value:string)=>value.normalize("NFKD").replace(/\p{Mark}/gu,"").toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu," ").trim();
const aliases=[["Bangalore","Bengaluru"],["Mumbai","Bombay"],["Chennai","Madras"],["Kolkata","Calcutta"],["Gurgaon","Gurugram"],["Trivandrum","Thiruvananthapuram"]];
/** Exact selections use their catalogue identity and documented aliases, not directional zones. */
export function discoveryPlaceNames(place:{value:string;country?:string;context?:string;cityId?:string;exact?:boolean}) {
  if(!place.exact&&!place.cityId)return discoveryCityNames(place.value,place.country,place.context);
  const city=getDeliveryCity(place.cityId);
  const names=[place.value,...city?[city.name]:[]];
  for(const group of aliases)if(names.some(name=>group.some(alias=>key(alias)===key(name))))names.push(...group);
  return [...new Set(names.flatMap(name=>[name.trim(),name.normalize("NFKD").replace(/\p{Mark}/gu,"").trim()]))].filter(Boolean);
}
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
