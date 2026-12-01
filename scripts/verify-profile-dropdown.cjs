const assert=require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
(async()=>{
 const b=await chromium.launch({headless:true}),c=await b.newContext({viewport:{width:1440,height:1000}});
 try{
  await c.addCookies([{name:process.env.TEST_SESSION_COOKIE_NAME,value:process.env.TEST_SESSION_TOKEN,domain:"localhost",path:"/",httpOnly:true,sameSite:"Lax"}]);
  const p=await c.newPage();let pages=0,searches=0;
  await p.route("**/api/v1/profiles/masters?**",async route=>{
    const url=new URL(route.request().url());
    if(url.searchParams.get("kind")!=="COUNTRY"){await route.continue();return;}
    const q=url.searchParams.get("q"),cursor=url.searchParams.get("cursor");
    const start=cursor?30:0;
    if(q){searches++;await route.fulfill({json:{data:{items:[{id:"india-test",name:"India",code:"IN"}],next:null}}});return;}
    pages++;
    await route.fulfill({json:{data:{items:Array.from({length:30},(_,i)=>({id:"test-country-"+(start+i),name:"Country "+String(start+i).padStart(2,"0"),code:"T"+(start+i)})),next:cursor?null:"page2"}}});
  });
  await p.goto("http://localhost:3001/en/dashboard?view=profile",{waitUntil:"domcontentloaded",timeout:180000});
  const profile=p.getByRole("region",{name:"Role profile",exact:true});
  await profile.waitFor({timeout:120000});
  const country=p.getByRole("combobox",{name:"Country",exact:true});
  // Owner address section contains the country/state/city selectors.
  const address=profile.getByRole("button",{name:/Location/});
  if(!await country.count()&&await address.count())await address.click();
  await country.waitFor({timeout:120000});await country.click();
  await p.getByRole("option",{name:"Country 00",exact:true}).waitFor();
  assert.equal(await p.getByRole("button",{name:/Load more/}).count(),0);
  await p.getByRole("option",{name:"Country 29",exact:true}).scrollIntoViewIfNeeded();
  await p.getByRole("option",{name:"Country 59",exact:true}).waitFor({timeout:10000});
  assert.ok(pages>=2);
  await p.getByRole("searchbox",{name:"Search Country",exact:true}).fill("India");
  await p.getByRole("option",{name:"India",exact:true}).waitFor();assert.ok(searches>0);
  await p.keyboard.press("Escape");assert.equal(await p.getByRole("listbox").count(),0);
  console.log(JSON.stringify({profileDropdownSearch:true,scrollLoadedNextPage:true,noLoadMoreButton:true,escapeClosesDropdown:true}));
 }finally{await b.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});

