import assert from "node:assert/strict";
import {test} from "node:test";
import {z} from "zod";
import {loanEnquiryTypes} from "@the-property-pillar/contracts";
import {collectionSchemas} from "../src/workspace/config.js";
import {validateNewSubmission} from "../src/workspace/validation.js";

const enquiry = {loanType: "HOME_LOAN", city: "Ambala", loanAmount: 4000000, propertyValue: 5000000, monthlyIncome: 100000, currency: "INR", phone: "+919876543210", consentAccepted: true};
test("home loan enquiry preserves amount, contact and consent validation", () => {
  assert.doesNotThrow(() => validateNewSubmission("loanInquiries", enquiry));
  for (const patch of [{consentAccepted: false}, {loanAmount: 0}, {loanAmount: 6000000}, {phone: "invalid"}]) {
    assert.throws(() => validateNewSubmission("loanInquiries", {...enquiry, ...patch}), z.ZodError);
  }
});
test("new unsupported finance products are rejected without blocking historical enquiries", () => {
  for (const loanType of loanEnquiryTypes.filter(value => value !== "HOME_LOAN")) {
    const saved = {...enquiry, loanType};
    assert.doesNotThrow(() => collectionSchemas.loanInquiries.parse(saved), "legacy schema stays compatible");
    assert.throws(() => validateNewSubmission("loanInquiries", saved), (error: unknown) => error instanceof z.ZodError && error.issues.some(issue => issue.path[0] === "loanType"));
    assert.doesNotThrow(() => validateNewSubmission("loanInquiries", {...saved, monthlyIncome: 120000}, saved));
    assert.throws(() => validateNewSubmission("loanInquiries", saved, enquiry), z.ZodError);
    assert.doesNotThrow(() => validateNewSubmission("loanInquiries", enquiry, saved));
  }
});
