import assert from "node:assert/strict";
import {test} from "node:test";
import {googleSignInHref} from "../src/features/auth/login-return";

test("Google buttons retain the page and query that opened the login popup",()=>{
 const params=new URL(googleSignInHref("en","/professionals","?city=Noida"),"https://example.invalid").searchParams;
 assert.equal(params.get("next"),"/professionals?city=Noida");assert.equal(params.get("locale"),"en");
});
test("Google buttons on the mobile sign-in page retain its original return destination",()=>{
 const next="/jobs/example/apply",params=new URL(googleSignInHref("en","/login","?next="+encodeURIComponent(next)),"https://example.invalid").searchParams;
 assert.equal(params.get("next"),next);
 assert(!new URL(googleSignInHref("en","/login","?next=https://outside.invalid"),"https://example.invalid").searchParams.get("next")?.startsWith("http"));
});
