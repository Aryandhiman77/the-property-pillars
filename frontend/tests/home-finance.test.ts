import assert from "node:assert/strict";
import {test} from "node:test";
import {calculateLoanSchedule, estimateLoanEligibility, loanRangeLabels} from "../src/features/marketplace/loan-schedule";
import {homeLoanOffers, loanQuoteStatus, lowestHomeLoanOffer, offerExpired} from "../src/config/home-loan-rates";
import {loanEnquiryOptions, loanEnquiryTypes} from "@the-property-pillar/contracts";

test("EMI matches an independent annuity formula and the minor-unit ledger reconciles", () => {
  for (const [amount, annual, years, unit] of [[5_000_000, 8.5, 20, 100], [100_000, 12, 1, 100], [1000, 0, 40, 1], [123456.789, 4.25, 7, 1000], [1_000_000_000, 30, 40, 100]]) {
    const schedule = calculateLoanSchedule(amount, annual, years, unit);
    const n = years * 12, r = annual / 1200;
    const independent = r ? schedule.principal * r * (1 + r) ** n / ((1 + r) ** n - 1) : schedule.principal / n;
    assert(Math.abs(schedule.payment - independent) <= 1, "EMI rounds to a currency minor unit");
    assert.equal(schedule.monthly.at(-1)?.balance, 0);
    assert.equal(schedule.monthly.reduce((sum, row) => sum + row.principal, 0), schedule.principal);
    assert.equal(schedule.monthly.reduce((sum, row) => sum + row.interest, 0), schedule.totalInterest);
    assert.equal(schedule.monthly.reduce((sum, row) => sum + row.payment, 0), schedule.total);
    for (const field of ["principal", "interest", "payment"] as const) {
      assert.equal(schedule.yearly.reduce((sum, row) => sum + row[field], 0), schedule.monthly.reduce((sum, row) => sum + row[field], 0));
    }
    for (const row of schedule.monthly) {
      assert.equal(row.payment, row.principal + row.interest);
      assert(row.balance >= 0 && row.principal >= 0);
    }
    if (annual === 0) assert.equal(schedule.totalInterest, 0);
  }
  assert.equal(calculateLoanSchedule(100_000, 12, 1, 100).payment, 888488);
  assert.equal(loanRangeLabels("en", "INR").currency, "INR");
  assert.equal(loanRangeLabels("en", "JPY").currency, "JPY");
});

test("eligibility agrees with an independent discounted payment series, including zero capacity and zero rate", () => {
  const result = estimateLoanEligibility(30, 60, 50_000, 5000, 55, 20, 8.5);
  const expected = Array.from({length: 240}, (_, month) => 22500 / (1 + 8.5 / 1200) ** (month + 1)).reduce((sum, value) => sum + value, 0);
  assert(Math.abs(result.principal - expected) < 0.00001);
  assert.equal(result.months, 240);
  assert.equal(estimateLoanEligibility(59, 60, 50_000, 0, 50, 20, 0).principal, 300000);
  assert.equal(estimateLoanEligibility(65, 60, 50_000, 0, 50, 20, 8.5).principal, 0);
  assert.equal(estimateLoanEligibility(30, 60, 50_000, 50_000, 50, 20, 8.5).principal, 0);
});

test("expiry includes the lender's entire stated Indian date and invalid dates fail closed", () => {
  assert.equal(offerExpired("2026-12-31", new Date("2026-12-31T18:29:59.999Z")), false);
  assert.equal(offerExpired("2026-12-31", new Date("2026-12-31T18:30:00Z")), true);
  for (const invalid of ["", "2026-02-30", "2026-13-01", "2026-1-1", "yesterday"]) assert(offerExpired(invalid, new Date("2026-12-25")));
  assert.equal(offerExpired(undefined, new Date("2026-12-25")), false);
  assert(offerExpired(undefined, new Date("invalid")));
});

test("dated and conflicting quotes are excluded from promoted rates; fee verification stays independent", () => {
  const now = new Date("2026-12-25T12:00:00Z");
  assert.equal(loanQuoteStatus({checkedOn: "2026-12-25"}, now), "checked");
  for (const quote of [{}, {checkedOn: "2026-11-25"}, {checkedOn: "2026-12-26"}, {checkedOn: "2026-02-30"}, {checkedOn: "2026-12-25", confirmationRequired: true}]) assert.equal(loanQuoteStatus(quote, now), "review");
  assert.equal(loanQuoteStatus({checkedOn: "2026-12-25", validThrough: "2026-12-24"}, now), "expired");
  assert.equal(lowestHomeLoanOffer(now)?.bank, "Bank of Baroda");
  assert.equal(lowestHomeLoanOffer(new Date("2027-02-01")), undefined);
  const baroda = homeLoanOffers.find(bank => bank.name === "Bank of Baroda")!;
  assert.equal(loanQuoteStatus(baroda, now), "checked");
  assert.equal(loanQuoteStatus(baroda.fee, now), "review");
  const icici = homeLoanOffers.find(bank => bank.name === "ICICI Bank")!;
  assert.equal(loanQuoteStatus(icici.fee, now), "review");
  assert.equal(loanQuoteStatus(icici, new Date("2027-01-01")), "expired");
  for (const bank of homeLoanOffers) for (const url of [bank.rateUrl, bank.fee.source, bank.applyUrl]) assert.equal(new URL(url).protocol, "https:");
});

test("new enquiry choices do not activate unsupported products; saved enquiry identities survive", () => {
  assert.deepEqual(loanEnquiryOptions().map(option => option.value), ["HOME_LOAN"]);
  for (const saved of loanEnquiryTypes) assert(loanEnquiryOptions(saved).some(option => option.value === saved));
  assert.deepEqual(loanEnquiryOptions("UNKNOWN"), loanEnquiryOptions());
});
