import {createHash} from "node:crypto";
import {parsePhoneNumberFromString, findPhoneNumbersInText} from "libphonenumber-js/max";

export const sourceId = (prefix, value) => prefix + createHash("sha256").update(value).digest("hex").slice(0,24);
const clean = v => typeof v === "string" ? v.replace(/\s+/g," ").trim() : "";
const url = v => {try {const u=new URL(v);return ["http:","https:"].includes(u.protocol)?u.href:null;}catch{return null;}};
const externalDirectory = /(^|\.)(indiamart\.com|justdial\.com|asianpaints\.com|jaquar\.com|facebook\.com|instagram\.com|youtube\.com)$/i;
const emailPattern = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const phone = value => {
  try {const p=parsePhoneNumberFromString(String(value),"IN");return p?.isValid() && ["MOBILE","FIXED_LINE_OR_MOBILE"].includes(p.getType()) ? p.number : null;}catch{return null;}
};
const professionalCategories = [
  ["Architect", /^(architect|architectural designer|architecture firm|landscape architect)$/i],
  ["Civil Engineer", /^civil engineer(ing company)?$/i],
  ["Structural Engineer", /^structural engineer$/i],
  ["Interior Designer", /^interior (designer|architect office|decorator)$/i],
  ["Contractor", /^(general contractor|contractor|construction company|home builder|roofing contractor|waterproofing service)$/i],
  ["Property Lawyer", /^(real estate attorney|conveyancer)$/i],
  ["Vastu Consultant", /^vastu consultant$/i],
  ["Document Writer", /^(document preparation service|deed writer)$/i],
  ["Surveyor", /^(land surveyor|real estate surveyor)$/i],
  ["Fabrication Specialist", /^(steel fabricator|metal fabricator)$/i],
  ["Pest Control", /^pest control service$/i],
];
const materials = [
  ["Cement","CEMENT",/\bcement\b/i],
  ["TMT steel bars","TMT_STEEL",/\bTMT\b|\bsariya\b|\bsaria\b/i],
  ["Stainless steel pipes","OTHER",/\b(?:stainless steel|SS\s*30[46])\s*(?:pipes?|tubes?)\b/i],
  ["Steel sheets","OTHER",/\b(?:steel|hr|ms)\s*(?:sheets?|plates?)\b/i],
  ["AAC blocks","BRICKS_BLOCKS",/\bAAC\s*(?:blocks?|wall)/i],
  ["Fly ash bricks","BRICKS_BLOCKS",/\bfly\s*ash\s*(?:bricks?|blocks?)/i],
  ["Bricks","BRICKS_BLOCKS",/\b(?:red\s+|wire[\s-]cut\s+)?bricks?\b/i],
  ["Concrete blocks","BRICKS_BLOCKS",/\b(?:concrete|cement|cinder)\s+blocks?\b/i],
  ["Floor tiles","TILES",/\bfloor\s*tiles?\b/i],
  ["Wall tiles","TILES",/\bwall\s*(?:and floor\s*)?tiles?\b/i],
  ["Tiles","TILES",/\btiles\b/i],
  ["Interior paints","PAINTS",/\binterior\s*(?:and exterior\s*)?paints?\b/i],
  ["Exterior paints","PAINTS",/\bexterior\s*paints?\b/i],
  ["Paints","PAINTS",/\b(?:quality\s+)?paints\b/i],
  ["Primers","PAINTS",/\bprimers?\b/i],
  ["Wall putty","PAINTS",/\b(?:wall\s+)?putty\b/i],
  ["Modular switches","ELECTRICALS",/\b(?:modular|touch)\s+switch(?:es)?\b/i],
["Wires and cables","ELECTRICALS",/\bwires\b|\bcables?\b|\b(?:copper|electrical)\s+wire\b/i],
  ["LED lighting","ELECTRICALS",/\bLED\s*(?:lights?|lighting|tube)/i],
  ["MCBs","ELECTRICALS",/\bMCBs?\b/i],
  ["RCCBs","ELECTRICALS",/\bRCCBs?\b/i],
  ["Distribution boards","ELECTRICALS",/\bdistribution\s+boards?\b/i],
  ["Plumbing fittings","PLUMBING",/\b(?:plumbing|pipe|sanitary)\s*(?:materials?|fittings?)\b/i],
  ["Pipes","PLUMBING",/\b(?:PVC|CPVC|UPVC|RCC)\s*pipes?\b/i],
  ["Taps","SANITARYWARE",/\btaps?\b|\bbasin\s+mixer\b|\bbib\s+cock\b/i],
  ["Showers","SANITARYWARE",/\bshowers?\b/i],
  ["Toilet seats","SANITARYWARE",/\btoilet\s*(?:seats?|pans?)\b/i],
  ["Sanitaryware","SANITARYWARE",/\bsanitary\s*(?:ware|products)\b/i],
  ["Sand","OTHER",/\b(?:crushed?\s+|m\s*|jamuna\s+)?sand\b|\bMsand\b/i],
  ["Aggregates","OTHER",/\baggregates?\b|\bbajri\b|\brodi\b/i],
  ["Granite","OTHER",/\bgranite\b/i],
  ["Marble","OTHER",/\bmarble\b/i],
  ["Tile adhesive","OTHER",/\btile\s+adhesives?\b/i],
  ["Jointing mortar","OTHER",/\b(?:jointing|joining|joint)\s+(?:mortar|morter)\b/i],
  ["Waterproofing products","OTHER",/\bwaterproof(?:ing)?\s*(?:products?|chemicals?)\b/i],
];
function structuredNodes(value, out=[]) {
  if(Array.isArray(value))for(const v of value)structuredNodes(v,out);
  else if(value && typeof value==="object"){out.push(value);for(const v of Object.values(value))if(v&&typeof v==="object")structuredNodes(v,out);}
  return out;
}
const textValue = v => typeof v==="object" && v ? clean(v.name || v.value) : clean(v);
function productCategory(name) {return materials.find(([, , re])=>re.test(name))?.[1] ?? null;}
function sourceEvidence(sourceUrl, kind, text) {return {url:sourceUrl,kind,text:clean(text).slice(0,1200)};}

export function prepareBusiness(place, evidence={pages:[]}) {
  if(place.countryCode!=="IN" || /new york/i.test(place.discoveryRegion??""))return {reason:"Outside requested Indian regions"};
  if(place.permanentlyClosed || place.temporarilyClosed)return {reason:"Business marked closed"};
  const name=clean(place.title),sourceUrl=url(place.url),website=url(place.website);
  if(!name || !sourceUrl)return {reason:"Missing business name or source URL"};
  const pages=evidence.pages??[];
  const websiteHost=website?new URL(website).hostname:"";
  const trustedPages=externalDirectory.test(websiteHost)?[]:pages;
  const owner=clean(place.ownerDescription);
  const identity=place.placeId || website || sourceUrl;
  const contacts=[];
  for(const value of [place.phoneUnformatted,place.phone]){
    const n=phone(value);if(n)contacts.push({type:"MOBILE",value:n,url:sourceUrl});
  }
  for(const p of findPhoneNumbersInText(owner,"IN")) {const n=phone(p.number.number);if(n)contacts.push({type:"MOBILE",value:n,url:sourceUrl});}
  // A Maps enrichment email is accepted only from the actual business domain or the business description.
  const ownerEmails=(owner.match(emailPattern)??[]);
  const emails=[...ownerEmails,...(place.emails??[]).filter(e=>{
    const host=String(e).split("@")[1]?.toLowerCase();return host&&websiteHost&&!externalDirectory.test(websiteHost)&&(websiteHost===host||websiteHost.endsWith("."+host));
  })];
  for(const e of emails)contacts.push({type:"EMAIL",value:e.toLowerCase(),url:sourceUrl});
  for(const page of trustedPages) {
    for(const l of page.links??[]){
      if(l.url.startsWith("mailto:"))contacts.push({type:"EMAIL",value:l.url.slice(7).split("?")[0].toLowerCase(),url:page.url});
      // Only explicit telephone links, not numbers found in unrelated page copy.
      if(l.url.startsWith("tel:")){const n=phone(l.url.slice(4));if(n)contacts.push({type:"MOBILE",value:n,url:page.url});}
    }
  }
  const validContacts=[...new Map(contacts.filter(c=>c.type==="MOBILE" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.value)&&!/(^|[._-])(career|hr|jobs|webmaster)|example\.|myname@|your@|noreply@|customercare@indiamart/i.test(c.value)).map(c=>[c.value,c])).values()];
  const mobile=validContacts.find(c=>c.type==="MOBILE")?.value??null;
  const email=validContacts.find(c=>c.type==="EMAIL")?.value??null;
  if(!mobile&&!email)return {reason:"No evidenced valid mobile number or business email"};
  const categories=[...new Set([place.categoryName,...(place.categories??[])].filter(Boolean))];
  const vendor=categories.some(c=>/supplier|supply store|tile store|tile manufacturer|paint store|building materials|brick manufacturer|steel distributor|iron and steel store|cement manufacturer/i.test(c));
  let services=professionalCategories.filter(([, re])=>categories.some(c=>re.test(c))).map(([name])=>name);
  // Generic engineering/legal hits must independently advertise the relevant property service.
  if(!services.length && /civil engineering/i.test(owner))services=["Civil Engineer"];
  if(!services.length && /property law|property registration|sale deed/i.test(owner)&&categories.some(c=>/law|legal|attorney/i.test(c)))services=["Property Lawyer"];
  if(!vendor && !services.length)return {reason:"Search result not a supported property profession or material supplier"};
  const offerings=[];
  if(vendor){
    for(const [label,category] of place.offered??[])offerings.push({name:label,category,evidence:sourceEvidence(place.offeringEvidenceUrl??sourceUrl,"BUSINESS_CATALOGUE",label),data:{}});
for(const [label,category,re] of materials)if(re.test(owner)) {
      if(label==="Cement" && /replacement (?:to|for) cement/i.test(owner))continue;
      if(label==="Tiles"&&offerings.some(o=>/tiles/i.test(o.name)) || label==="Paints"&&offerings.some(o=>/paints/i.test(o.name)))continue;
      if(!offerings.some(o=>o.name.toLowerCase()===label.toLowerCase()))offerings.push({name:label,category,evidence:sourceEvidence(sourceUrl,"MAPS_BUSINESS_DESCRIPTION",owner),data:{}});
    }
    for(const page of trustedPages)for(const node of structuredNodes(page.structured??[])){
      if(![].concat(node["@type"]??[]).includes("Product"))continue;
      const productName=textValue(node.name),category=productCategory(productName);
      if(!productName||productName.length>160||!category)continue;
      const image=[].concat(node.image??[]).map(i=>url(typeof i==="string"?i:i?.url)).filter(Boolean).slice(0,20);
      const data={...(textValue(node.brand)?{brand:textValue(node.brand)}:{}),...(clean(node.sku)?{sku:clean(node.sku)}:{}),...(clean(node.model)?{variant:clean(node.model)}:{}),...(image.length?{mediaUrls:image}:{})};
      // Prices are imported only from a complete, explicit single Offer.
      const offer=Array.isArray(node.offers)?null:node.offers;
      const amount=Number(offer?.price);
      if(offer?.price!=null && Number.isFinite(amount)&&amount>0&&offer.priceCurrency==="INR")Object.assign(data,{pricingType:"FIXED",indicativePrice:amount,currency:"INR"});
      const previous=offerings.find(o=>o.name.toLowerCase()===productName.toLowerCase());
      const item={name:productName,category,evidence:sourceEvidence(page.url,"STRUCTURED_PRODUCT",node.description??productName),data};
      if(previous)Object.assign(previous,item);else offerings.push(item);
    }
    // Category-only Maps matches do not establish any particular product listing.
    if(!offerings.length)return {reason:"Supplier found, but no actual product catalogue evidence"};
  }else {
    for(const category of services)offerings.push({name:category+" services",category,evidence:sourceEvidence(sourceUrl,place.sourceKind??"MAPS_BUSINESS_CATEGORY",categories.join(", ")),data:{}});
  }
  let whatsapp=null;
  for(const page of trustedPages)for(const l of page.links??[]){
    try{const u=new URL(l.url);if(["wa.me","api.whatsapp.com","web.whatsapp.com"].includes(u.hostname)){
      const n=phone(u.hostname==="wa.me"?u.pathname.slice(1):u.searchParams.get("phone"));if(n)whatsapp??=n;
    }}catch{}
  }
  const logo=trustedPages.flatMap(page=>(page.images??[]).filter(img=>/logo/i.test(img.alt+" "+img.url)).map(img=>url(img.url))).find(Boolean)??null;
  const role=vendor?"VENDOR":"PROFESSIONAL";
  const about=owner || name+" offers "+offerings.map(o=>o.name.toLowerCase()).join(", ")+".";
  const id=sourceId("maps-business-",identity+"|"+role);
  const officeGallery=[...new Set([...(place.imageUrls??[]),place.imageUrl].map(url).filter(Boolean))].slice(0,30);
  return {profile:{id,sourceIdentity:identity,role,displayName:name,mobile,email,contacts:validContacts,website,whatsapp,logoUrl:logo,
    about:about.slice(0,2000),city:clean(place.city)||null,state:clean(place.state)||null,countryCode:"IN",address:clean(place.address)||null,postalCode:clean(place.postalCode)||null,
    latitude:typeof place.location?.lat==="number"?place.location.lat:null,longitude:typeof place.location?.lng==="number"?place.location.lng:null,
    discoveryRegion:place.discoveryRegion,categories,officeImageUrls:officeGallery,openingHours:place.openingHours??[],sourceUrl,sourceKind:place.sourceKind??"GOOGLE_MAPS",
    fetchedAt:place.scrapedAt??null,verification:"NOT_SUBMITTED",
    missingFields:["verified ownership","verified phone/email",...(whatsapp?[]:["WhatsApp number"]),...(logo?[]:["business logo"])]},
    listings:offerings.map(o=>({id:sourceId(vendor?"maps-product-":"maps-service-",id+"|"+o.name.toLowerCase()),title:vendor?o.name:name,
      description:vendor?o.name+" supplied by "+name+". Confirm current specifications, price and availability with the supplier.":about.slice(0,2000),
      category:o.category,serviceName:o.name,evidence:o.evidence,data:{...o.data,...(vendor&&!o.data.pricingType?{pricingType:"ON_REQUEST"}:{})},
      missingFields:vendor?["unit (unless stated)","minimum order (unless stated)","current stock","delivery terms"]:["years of experience (unless stated)","service price"]}))};
}

