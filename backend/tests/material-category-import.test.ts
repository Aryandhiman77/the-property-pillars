import {test} from "node:test";
import assert from "node:assert/strict";
import {planCategoryImport} from "../src/materials/category-import.js";

test("category imports preserve explicit identity instead of merging broad search aliases",()=>{
  const existing=[{code:"PAINTS",name:"Paints",active:true,sortOrder:0}];
  const plan=planCategoryImport("name,code\nPaint,PAINT",existing);
  assert.deepEqual(plan.errors,[]);assert.equal(plan.created,1);assert.equal(plan.updated,0);assert.equal(plan.rows[0]?.code,"PAINT");
  assert.equal(planCategoryImport("name\nPaint\nPaints",existing).errors.length,0);
  const separate=planCategoryImport("name,code\nBricks,BRICKS\nBlocks,BLOCKS\nDoors,DOORS\nWindows,WINDOWS",[]);
  assert.deepEqual(separate.rows.map(row=>row.code),["BRICKS","BLOCKS","DOORS","WINDOWS"]);
});

test("category CSV supports BOM, quoting, embedded commas and existing status preservation",()=>{
  const plan=planCategoryImport('\uFEFFname,code,sortOrder,active\r\n"Reclaimed wood, beams",RECLAIMED,4,true\r\n"Insulation ""premium""",INSULATION,,\r\n',[
    {code:"INSULATION",name:"Insulation",active:false,sortOrder:8},
  ]);
  assert.deepEqual(plan.errors,[]);assert.equal(plan.created,1);assert.equal(plan.updated,1);
  assert.equal(plan.rows[0]?.name,"Reclaimed wood, beams");
  assert.deepEqual(plan.rows[1],{row:3,name:'Insulation "premium"',code:"INSULATION",active:false,sortOrder:8,action:"update"});
  assert.equal(planCategoryImport("name\nReady-mix concrete",[]).rows[0]?.code,"READY_MIX_CONCRETE");
  assert.equal(planCategoryImport("name\nBespoke materials",[{code:"CUSTOM_CODE",name:"Bespoke materials",active:true,sortOrder:2}]).rows[0]?.action,"update");
});

test("category CSV rejects ambiguous headers, malformed quoting, duplicates and invalid values",()=>{
  for(const csv of ['title\nCement','name,name\nCement,Cement','name\n"Unclosed','name\n"Closed"junk','name\n'+Array(501).fill('Test').join('\n')])
    assert.throws(()=>planCategoryImport(csv,[]));
  const errors=planCategoryImport('name,code,sortOrder,active\nOne,ONE,0,true\nTwo,ONE,0,true\nThree,THREE,-1,true\nFour,FOUR,0,maybe\nFive,ILLEGAL/CODE,0,true\n',[]).errors;
  assert.deepEqual(errors.map(row=>row.row),[3,4,5,6]);
  assert.equal(planCategoryImport('name,code\nExisting,NEW_CODE',[{code:"OLD_CODE",name:"Existing",active:true,sortOrder:0}]).errors.length,1);
  assert.equal(planCategoryImport('name,code\nLong code,'+'A'.repeat(101),[]).errors.length,1);
});
