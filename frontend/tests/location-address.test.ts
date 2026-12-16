import assert from "node:assert/strict";
import { test } from "node:test";
import { missingServiceAddressFields } from "@the-property-pillar/contracts";
import { completionTarget } from "../src/features/profiles/completion-navigation";
import {guestLocationAddressInitialized,readGuestLocationAddress,writeGuestLocationAddress,guestLocationAddressKey,type LocationAddressDraft} from "../src/features/location/location-address";
test("GPS drafts remain incomplete until service contact, street, landmark and postal code are present", () => {
  const draft = {
    name: "Test User",
    mobile: "+12025550100",
    addressLine1: "",
    landmark: "",
    city: "Ambala",
    countryCode: "IN",
    postalCode: "133001",
  };
  assert.deepEqual(
    missingServiceAddressFields(draft).map((field) => field.key),
    ["addressLine1", "landmark"],
  );
  assert.equal(
    missingServiceAddressFields({
      ...draft,
      addressLine1: "12 Example Street",
      landmark: "Near park",
    }).length,
    0,
  );
  assert(missingServiceAddressFields({...draft,addressLine1:"12 Example Street",landmark:"Near park",pinConfirmed:false}).some(field=>field.key==="pinConfirmed"));
  assert(
    missingServiceAddressFields({ ...draft, postalCode: "" }).some(
      (field) => field.key === "postalCode",
    ),
  );
  assert.deepEqual(
    completionTarget("BLUE_COLLAR_WORKER", "Account", "My addresses"),
    { step: 0, id: "account-field-location" },
  );
});

test("guest location keeps only the first address while explicit postal edits remain available",t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,"localStorage"),values=new Map<string,string>();
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value),removeItem:(key:string)=>values.delete(key)}});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,"localStorage",previous);else Reflect.deleteProperty(globalThis,"localStorage");});
  const first:LocationAddressDraft={latitude:30.335,longitude:76.865,accuracy:20,addressLine1:"First street",addressLine2:"",city:"Ambala",state:"Haryana",countryCode:"IN",postalCode:""};
  assert.equal(guestLocationAddressInitialized(),false);
  writeGuestLocationAddress(first);
  assert.equal(guestLocationAddressInitialized(),true);
  writeGuestLocationAddress({...first,latitude:28.6,city:"Delhi",postalCode:"110001"});
  assert.equal(readGuestLocationAddress()?.city,"Ambala");assert.equal(readGuestLocationAddress()?.latitude,first.latitude);
  writeGuestLocationAddress({...first,postalCode:"133001"},true);
  assert.equal(readGuestLocationAddress()?.postalCode,"133001");
  writeGuestLocationAddress(null);
  assert.equal(values.get(guestLocationAddressKey),undefined);assert.equal(guestLocationAddressInitialized(),true);
  writeGuestLocationAddress({...first,city:"Delhi"});
  assert.equal(readGuestLocationAddress(),null,"clearing a migrated guest draft must not re-enable automatic additions");
});
