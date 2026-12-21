import {test} from "node:test";
import assert from "node:assert/strict";
import {canSyncDirectoryUrl,directoryNavigationMatches,readDirectoryNavigation} from "../src/features/marketplace/directory-navigation";
test("old listing state cannot overwrite an incoming Noida search",()=>{
 const old="?nearCity=Ambala&view=grid";
 assert.equal(canSyncDirectoryUrl(old,"?place="+encodeURIComponent(JSON.stringify({kind:"city",value:"Noida",country:"IN"}))),false);
 assert.equal(canSyncDirectoryUrl(old,"?q=Noida"),false);
 assert.equal(canSyncDirectoryUrl("?q=Ambala","?q=Noida"),false);
 assert.equal(canSyncDirectoryUrl(old,"?nearCity=Noida&view=list"),true);
 assert.equal(canSyncDirectoryUrl("?page=3&intent=SALE","?intent=SALE&page=3"),true);
 assert.equal(canSyncDirectoryUrl("?page=3","?page=1"),false);
});
test("restoration waits for incoming controls while default GPS changes remain synchronizable",()=>{
 const base={city:"",keyword:"",country:"",intent:"",category:"",propertyType:"",filters:"",page:1,sort:"match",grid:true};
 const old=readDirectoryNavigation("dealers",base,"?nearCity=Ambala"),next=readDirectoryNavigation("dealers",base,"?place="+encodeURIComponent(JSON.stringify({kind:"city",value:"Noida",country:"IN"})));
 assert.equal(directoryNavigationMatches(old,next),false);
 assert.equal(directoryNavigationMatches(next,next),true);
 assert.equal(directoryNavigationMatches(readDirectoryNavigation("workers",base,"?nearCity=Noida"),readDirectoryNavigation("workers",base,"?nearCity=Ambala")),true);
});
