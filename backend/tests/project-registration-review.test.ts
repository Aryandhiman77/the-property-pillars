import assert from "node:assert/strict";
import {test} from "node:test";
import {image} from "../src/projects/validation.js";

test("new photo groups coexist with existing categories and preserve title metadata",()=>{
 for(const category of ["Cover","Interior","Exterior","Clubhouse","Sample flat","Other"]){
  const input={url:"https://example.test/photo.webp",category,classification:"Actual photo",caption:"Clubhouse view",alt:"Clubhouse view",sortOrder:0};
  const parsed=image.parse(input);assert.equal(parsed.category,category);assert.equal(parsed.caption,"Clubhouse view");
 }
});

test("ordinary project images can be saved without claiming an image classification",()=>{
  const cover={url:"https://example.test/cover.webp",category:"Cover",sortOrder:0};
  assert.equal(image.parse(cover).classification, undefined);
  assert.equal(image.parse({...cover,classification:null}).classification, null);
});
