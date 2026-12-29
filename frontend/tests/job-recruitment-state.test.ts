import assert from "node:assert/strict";
import {test} from "node:test";
import {readPropertySearch} from "../src/features/home/property-search-params";
import {changeDiscoveryLocation} from "../src/features/location/discovery-location";
import {directoryFilterOptions} from "../src/features/home/search-scopes";
import {getCollectionDescriptor} from "../src/features/dashboard/collection-config";
import {marketplaceTabLabels} from "../src/i18n/marketplace-tab-labels";
import {publicTasks} from "../src/config/public-tasks";
test("category, employment and mode remain independent through URL and city restoration",()=>{
 const params=new URLSearchParams(readPropertySearch({jobCategory:"SKILLED_TRADES",employment:"CONTRACT",workMode:"REMOTE"}));
 const next=changeDiscoveryLocation(params,{city:"Noida",countryCode:"IN",locationMode:"city"});
 for(const [key,value] of params)assert.equal(next.get(key),value);
 const options=directoryFilterOptions("jobs",{});assert(options.some(row=>row.key==="employment"));assert(options.some(row=>row.key==="workMode"));
});
test("posting, applying, finding vacancies and finding worker services are separate journeys",()=>{
 const fields=getCollectionDescriptor("jobs").fields;
 assert(fields.some(row=>row.key==="category"&&!row.required));assert(!fields.some(row=>row.key==="jobType"));
 assert.equal(publicTasks["jobs/post"].collection,"jobs");assert.equal(publicTasks["jobs/apply"].collection,"jobApplications");
 assert.equal(marketplaceTabLabels("en")[5],"Find Jobs");assert.equal(marketplaceTabLabels("hi")[5],"नौकरियाँ खोजें");
 assert.equal(getCollectionDescriptor("workerProfiles").key,"workerProfiles");
});
