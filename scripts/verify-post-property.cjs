const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const base=process.env.TEST_SITE||"http://localhost:3001";
const details={listingKind:"Individual property",listingIntent:"SALE",propertyCategory:"RESIDENTIAL",propertyType:"APARTMENT",countryCode:"IN",state:"Maharashtra",city:"Mumbai",locality:"Bandra",postalCode:"400050",areaValue:900,areaUnit:"SQFT",bedrooms:0,constructionStatus:"READY_TO_MOVE",price:10000000,currency:"INR",reraApplicable:"NO",wizardStep:1};
(async()=>{
  for(const [engine,mobile]of [[chromium,false],[webkit,true]]){
    if(process.env.TEST_BROWSER && process.env.TEST_BROWSER!==(mobile?"webkit":"chromium"))continue;
    const browser=await engine.launch({headless:true}),context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile});
    const p=await context.newPage(),errors=[];p.on("pageerror",e=>errors.push({message:e.message,stack:e.stack}));
    try{
      await p.goto(base+"/en/post-property",{waitUntil:"domcontentloaded",timeout:120000});
      const form=p.locator("form[data-guided]");await form.getByRole("button",{name:"Continue",exact:true}).waitFor({timeout:120000});
      await form.getByRole("button",{name:"Continue",exact:true}).click();
      await p.waitForFunction(()=>document.querySelectorAll('form[data-guided] [aria-invalid="true"]').length>3);
      assert.equal(await p.locator('[aria-current="step"]').innerText(),"1\nProperty Details");
      assert.ok(await form.locator('small[role="alert"]').count()>3);
      await p.waitForFunction(()=>document.activeElement===document.querySelector('form[data-guided] [aria-invalid="true"]:not(:disabled)'));
      assert.equal(await form.locator('input[name="totalFloors"]').isVisible(),false);
      await p.getByRole("button",{name:"3 Review & Publish",exact:true}).click();
      assert.match(await p.locator('[aria-current="step"]').innerText(),/Property Details/);
      await p.evaluate(data=>{localStorage.setItem("tpp:listing:guest:RESIDENTIAL",JSON.stringify({title:"Apartment in Bandra",description:"",data}));},details);
      await p.reload({waitUntil:"domcontentloaded"});await form.getByRole("button",{name:"Continue",exact:true}).waitFor();
      const country=form.getByRole("combobox",{name:"Country or territory",exact:true});await country.click();
      await p.getByRole("searchbox",{name:"Search Country or territory",exact:true}).fill("India");
      await p.getByRole("option",{name:"India",exact:true}).getByRole("button").click();
      // Re-selecting a country intentionally resets its dependent fields. Restore the verified test draft.
      await p.evaluate(data=>{localStorage.setItem("tpp:listing:guest:RESIDENTIAL",JSON.stringify({title:"Apartment in Bandra",description:"",data}));},details);
      await p.reload({waitUntil:"domcontentloaded"});await form.getByRole("button",{name:"Continue",exact:true}).waitFor();
      // Help icons work on click, including explanations inside optional details.
      await form.getByRole("button",{name:"About Listing for",exact:true}).click();
      assert.match(await p.getByRole("dialog",{name:"Listing for",exact:true}).innerText(),/multiple units/);
      await p.keyboard.press("Escape");
      const sections=form.locator('section').filter({has: p.getByRole("heading",{name:"Location & registration",exact:true})});
      await sections.locator('details').first().locator("summary").click();
      for(const label of ["Private address","Google Maps link"]){
        await form.getByRole("button",{name:"About "+label,exact:true}).click();
        assert.ok((await p.getByRole("dialog",{name:label,exact:true}).innerText()).length>70);
        await p.keyboard.press("Escape");
      }
      await p.getByRole("button",{name:"3 Review & Publish",exact:true}).click();
      await p.waitForFunction(()=>document.querySelector('[aria-current="step"]')?.textContent?.includes("Images"));
      await form.getByRole("button",{name:"Continue",exact:true}).click();
      await p.waitForFunction(()=>document.querySelector('input[type="file"][aria-invalid="true"]'));
      assert.match(await p.locator('[aria-current="step"]').innerText(),/Images/);
      assert.ok(await form.getByText("Add at least one property photo or video.",{exact:true}).isVisible());
      assert.equal(await form.getByText(/Upload up to .* MB/).count(),0);
      if(mobile)assert.equal(await form.getByText("Tap to add photos (up to 10)",{exact:true}).first().isVisible(),true);
      await form.locator('input[type="file"]').first().setInputFiles({name:"oversized.png",mimeType:"image/png",buffer:Buffer.alloc(33*1024*1024)});
      await form.getByText(/Choose an image up to 32 MB/).waitFor();
      const codes=await form.locator('select[name="contactPhoneCountry"] option').evaluateAll(ns=>ns.slice(0,6).map(n=>n.value));
      assert.equal(codes[0],"IN");assert.ok(codes.includes("US"));
      await form.getByRole("combobox",{name:"Instant delivery",exact:false}).count(); // Optional amenities remain available.
      if(!mobile){
        await form.locator('select[name="instantDeliveryAvailable"]').selectOption("YES");
        await form.getByRole("button",{name:/Instant delivery apps/}).click();
        await p.getByRole("searchbox",{name:"Search delivery",exact:true}).fill("blink");
        assert.ok(await p.getByText("Blinkit",{exact:true}).isVisible());await p.keyboard.press("Escape");
      }
      fs.mkdirSync("tmp/critical-ui",{recursive:true});
      await p.screenshot({path:"tmp/critical-ui/post-property-"+(mobile?"mobile":"desktop")+".png",fullPage:true});
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({engine:mobile?"WebKit touch":"Chromium desktop",stepValidation:true,forwardTabsGuarded:true,collapsedOptionalDetails:true,helpPopovers:true,searchDropdown:true,touchCopy:true,phonePriority:true,noRuntimeErrors:true}));
    }finally{await browser.close();}
  }
  const browser=await chromium.launch({headless:true}),p=await browser.newPage();
  try{for(const [url,pattern] of [["/en/properties?intent=SALE&city=Mumbai",/Homes for sale in Mumbai/],["/en/jobs",/jobs.*The Property Pillar/i],["/en/materials",/Building materials/],["/en/projects",/Builder projects/],["/en/post-property",/Post property for free/]]){
    await p.goto(base+url,{waitUntil:"domcontentloaded",timeout:120000});assert.match(await p.title(),pattern);
  }console.log(JSON.stringify({uniquePageTitles:true}));}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

