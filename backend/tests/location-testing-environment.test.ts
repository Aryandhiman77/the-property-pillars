import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {readConfiguredEnvironmentMode} from "../src/config/load-environment.js";

test("the configured root .env mode takes priority over a development fallback",()=>{
  const directory=mkdtempSync(join(tmpdir(),"tpp-location-mode-"));
  const root=join(directory,"project.env"),fallback=join(directory,"backend.env");
  try{
    writeFileSync(root,"NODE_ENV=production\n");writeFileSync(fallback,"NODE_ENV=development\n");
    assert.equal(readConfiguredEnvironmentMode([root,fallback]),"production");
    writeFileSync(root,"NODE_ENV=development\n");
    assert.equal(readConfiguredEnvironmentMode([root,fallback]),"development");
    writeFileSync(root,"# no mode configured\n");
    assert.equal(readConfiguredEnvironmentMode([root,fallback]),"development");
    assert.equal(readConfiguredEnvironmentMode([join(directory,"absent.env")]),undefined);
  }finally{unlinkSync(root);unlinkSync(fallback);rmdirSync(directory);}
});
