import {Prisma} from "@prisma/client";
import {propertyComparisonContext} from "@the-property-pillar/contracts";
import {propertyTypeFilter} from "./search-filters.js";

export function propertyPriceFilters(input:Record<string,unknown>):Prisma.WorkspaceItemWhereInput[]{
 const context=propertyComparisonContext(input),query:Record<string,unknown>={...input,...context},filters:Prisma.WorkspaceItemWhereInput[]=[];
 if(context?.intent==="SALE"){delete query.priceFrequency;delete query.priceBasis;}
 if(context){filters.push({data:{path:["listingIntent"],equals:context.intent}},{data:{path:["currency"],equals:context.currency}});}
 if(query.priceFrequency)filters.push({data:{path:["priceFrequency"],equals:String(query.priceFrequency)}});
 if(query.priceBasis==="BED"||query.priceBasis==="ROOM")filters.push({data:{path:["rentalUnit"],equals:query.priceBasis==="BED"?"Per Bed":"Per Room"}});
 if(query.priceBasis==="PROPERTY")filters.push({AND:[{OR:[{data:{path:["rentalUnit"],equals:Prisma.AnyNull}},{AND:[{NOT:{data:{path:["rentalUnit"],equals:"Per Bed"}}},{NOT:{data:{path:["rentalUnit"],equals:"Per Room"}}}]}]},{OR:[{data:{path:["offeringScope"],equals:Prisma.AnyNull}},{NOT:{data:{path:["offeringScope"],equals:"Bed or room"}}}]}]});
 if(query.priceBasis==="PROPERTY")filters.push({OR:[{data:{path:["offeringScope"],equals:"Entire property"}},{AND:[{OR:[{data:{path:["propertyCategory"],equals:Prisma.AnyNull}},{NOT:{data:{path:["propertyCategory"],equals:"PG_SHARED"}}}]},{OR:[{data:{path:["propertyType"],equals:Prisma.AnyNull}},{NOT:{OR:["PAYING_GUEST","CO_LIVING","PRIVATE_ROOM","SHARED_ROOM","STUDENT_HOUSING"].map(propertyTypeFilter)}}]}]}]});
 if(context)filters.push({AND:[{property:{price:{gt:0}}},{OR:[{data:{path:["priceMode"],equals:Prisma.AnyNull}},{NOT:{data:{path:["priceMode"],equals:"ON_REQUEST"}}}]}]});
 if(typeof query.minPrice==="number")filters.push({property:{OR:[{price:{gte:query.minPrice}},{priceMode:"RANGE",maxPrice:{gte:query.minPrice}}]}});
 if(typeof query.maxPrice==="number")filters.push({property:{price:{lte:query.maxPrice}}});
 return filters;
}
