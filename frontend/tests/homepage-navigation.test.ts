import assert from "node:assert/strict";
import {test} from "node:test";
import {propertyCategoryCards,professionalServiceGroups,unlocalizedPath} from "@the-property-pillar/contracts";
import {marketplaceMainLinks,marketplaceMoreLinks,marketplaceServiceLinks} from "../src/config/marketplace-navigation";
import {audienceMenus} from "../src/components/layout/audience-menus";
import {populatedPropertyCategories} from "../src/features/home/home-browse-state";
import {homeDiscoveryLabels} from "../src/i18n/home-discovery-labels";
import {marketplaceNavigationLabels} from "../src/i18n/marketplace-navigation-labels";
import {locales} from "../src/i18n/config";
import {getCollectionDescriptor} from "../src/features/dashboard/collection-config";
import {publicTasks} from "../src/config/public-tasks";
import {loginHref} from "../src/features/auth/login-return";
const translate=(key:string)=>key;

test("main destinations include separate sale/rent/lease routes and valid professional service groups",()=>{
 for(const locale of locales){
  const links=marketplaceMainLinks(locale,translate,"Articles"),urls=links.map(link=>new URL(link.href,"https://example.invalid"));
  for(const intent of ["SALE","RENT","LEASE"])assert(urls.some(url=>unlocalizedPath(url.pathname)==="/properties"&&url.searchParams.get("intent")===intent));
  for(const path of ["/projects","/dealers","/builders","/professionals","/workers","/materials","/finance-services","/jobs","/articles"])assert(urls.some(url=>unlocalizedPath(url.pathname)===path));
  assert.equal(new Set(links.map(link=>link.href)).size,links.length);
  const services=marketplaceServiceLinks(locale,translate);assert.equal(services.length,7);
  for(const link of services){const url=new URL(link.href,"https://example.invalid"),group=url.searchParams.get("professionalGroup");if(group)assert(professionalServiceGroups.some(item=>item.code===group));assert.notEqual(unlocalizedPath(url.pathname),"/finance-services");}
  const more=marketplaceMoreLinks(locale,translate,"Articles");assert(more.some(link=>link.href.endsWith("/finance-services#emi-calculator")));assert(more.some(link=>link.href.endsWith("/info/contact")));assert(marketplaceNavigationLabels(locale).more.length);
 }
});
test("audience menus and existing numeric browse categories stay stable; additions are appended",()=>{
 const menus=audienceMenus("en",translate,"Articles","Ambala","IN");
 assert.deepEqual(menus.map(menu=>menu.label),["For Buyers","For Tenants","For Owners","For Dealers / Builders"]);
 assert.equal(menus[0].categories[5].label,"Articles");assert.equal(menus[0].categories[6].label,"services");
 assert.equal(menus[2].categories[3].label,"services");assert.equal(menus[3].categories[4].label,"Articles");
 for(const menu of menus)assert.equal(menu.categories.at(-1)?.label,"More");
 const picks=menus[1].categories[0].columns[1].links;assert(new URL(picks[1].href,"https://example.invalid").searchParams.has("featured"));assert.equal(new URL(picks.at(-1)!.href,"https://example.invalid").searchParams.get("intent"),"LEASE");
});
test("empty property cards are hidden without changing valid category definitions",()=>{
 const original=JSON.stringify(propertyCategoryCards);
 assert.deepEqual(populatedPropertyCategories({apartment:3,plot:0,villa:0,townhouse:NaN,builderFloor:-1}),["apartment"]);
 assert.deepEqual(populatedPropertyCategories({apartment:3},["VILLA"]),[]);
 assert.deepEqual(populatedPropertyCategories({}),[]);assert.deepEqual(populatedPropertyCategories(null),[]);
 assert.equal(populatedPropertyCategories(undefined).length,6);assert.equal(JSON.stringify(propertyCategoryCards),original);
 assert.equal(homeDiscoveryLabels("en").affordable,"Affordable properties");
 assert.equal(homeDiscoveryLabels("en").mid,"Mid-segment properties");assert.equal(homeDiscoveryLabels("en").luxury,"Luxury properties");
});
test("material supplier onboarding keeps the existing form-first, vendor-only return journey",()=>{
 const task=publicTasks["materials/add-product"];assert.equal(task.collection,"materialProducts");
 assert.deepEqual(getCollectionDescriptor(task.collection).createRoles.filter(role=>role!=="ADMIN"),["VENDOR"]);
 const url=new URL(loginHref("hi","/hi/materials/add-product"),"https://example.invalid");assert.equal(url.searchParams.get("next"),"/hi/materials/add-product");
});
