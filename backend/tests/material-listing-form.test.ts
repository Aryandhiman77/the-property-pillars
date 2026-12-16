import assert from "node:assert/strict";
import {test} from "node:test";
import {validateTransitionReadiness} from "../src/workspace/validation.js";

test("material submission requires brand and conditional selling prices without removed delivery requirements", () => {
  const base = {brand:"Test Brand",category:"CEMENT",unit:"BAG",minimumOrderQuantity:1,availabilityStatus:"IN_STOCK",mediaUrls:["https://example.com/cement.jpg"]};
  const check = (extra:Record<string,unknown>) => validateTransitionReadiness("materialProducts","PUBLISHED",{...base,...extra},"Construction cement supplied in sealed bags.");
  assert.doesNotThrow(()=>check({pricingType:"ON_REQUEST"}));
  assert.doesNotThrow(()=>check({pricingType:"FIXED",indicativePrice:400,currency:"INR"}));
  assert.doesNotThrow(()=>check({pricingType:"RANGE",indicativePrice:400,maxPrice:450,currency:"INR"}));
  assert.throws(()=>check({brand:"",pricingType:"ON_REQUEST"}));
  assert.throws(()=>check({pricingType:"FIXED"}));
  assert.throws(()=>check({pricingType:"RANGE",indicativePrice:400,currency:"INR"}));
  assert.throws(()=>check({pricingType:"RANGE",indicativePrice:400,maxPrice:300,currency:"INR"}));
});
