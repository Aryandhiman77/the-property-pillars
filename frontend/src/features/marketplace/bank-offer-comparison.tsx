"use client";

import Button from "@mui/material/Button";
import {ArrowUpRight} from "lucide-react";
import Image from "next/image";
import {useLocale, useNow} from "next-intl";
import {homeLoanOffers, lowestHomeLoanOffer, loanQuoteStatus} from "@/config/home-loan-rates";
import {LoanQuoteSource} from "./loan-quote-source";
import styles from "./home-loan-guide.module.css";

export function BankOfferComparison({principal}: {principal?: number}) {
  const now = useNow({updateInterval: 60_000});
  const locale = useLocale();
  const money = new Intl.NumberFormat(locale === "en" ? "en-IN" : locale, {style: "currency", currency: "INR", maximumFractionDigits: 0});
  const lowest = lowestHomeLoanOffer(now);
  return <section id="bank-offers" className={styles.panel} aria-labelledby="bank-offers-title">
    <header className={styles.intro}><h2 id="bank-offers-title">Compare home loan offers</h2>
      {lowest && <p>Lowest recently checked starting rate in this list: <strong>{lowest.rate.toFixed(2)}% p.a.</strong> from {lowest.bank}. Borrower conditions apply.</p>}
      <p>Compare the same borrower band, rate type and fees. Listed banks are independent lenders; inclusion does not imply a lending partnership or approval. Rates may change after checking.</p>
      <p>{principal ? `Processing estimates use your ${money.format(principal)} loan amount.` : "Indian banks quote processing fees in rupees. Select INR in the calculator for a fee estimate."} Applicable taxes and separate charges are extra.</p>
    </header>
    <div className={styles.columnHeads} aria-hidden="true"><span>Bank</span><span>Annual interest</span><span>Processing fee</span><span /></div>
    <ul className={styles.offers}>{homeLoanOffers.map(bank => {
      const status = loanQuoteStatus(bank, now);
      const feeStatus = loanQuoteStatus(bank.fee, now);
      return <li key={bank.name}>
        <h3 className={styles.bankIdentity}>
          <Image src={bank.logo} width={128} height={32} alt="" unoptimized />
          {bank.name}
        </h3>
        <div><span className={styles.mobileLabel}>Annual interest</span>
          <strong>{status === "checked" ? bank.rate + " p.a." : "Check latest rate"}</strong>
          {status !== "checked" && <small className={styles.referenceQuote}>{status === "expired" ? "Expired quote" : "Reference quote"}: {bank.rate} p.a.</small>}
          <p>{bank.terms}</p>
          <LoanQuoteSource quote={bank} now={now} href={bank.rateUrl} label="Official rate sheet" />
        </div>
        <div><span className={styles.mobileLabel}>Processing fee</span>
          <strong>{feeStatus !== "checked" ? "Confirm fee with bank" : principal ? `${bank.fee.label} · ${money.format(bank.fee.estimate(principal))}` : "Fee schedule"}</strong>
          {feeStatus !== "expired" && <p>{feeStatus === "review" && !bank.fee.checkedOn ? "Previously recorded: " : ""}{bank.fee.details}</p>}
          <LoanQuoteSource quote={bank.fee} now={now} href={bank.fee.source} label="Official fee schedule" />
        </div>
        <div><Button size="small" variant="outlined" href={bank.loanPageUrl ?? bank.applyUrl} target="_blank" rel="noreferrer"
          aria-label={`Apply now with ${bank.name}`} endIcon={<ArrowUpRight size={14} />}>Apply now</Button>
          {bank.loanPageUrl && <a className={styles.source} href={bank.applyUrl} target="_blank" rel="noreferrer">Direct application portal</a>}
        </div>
      </li>;
    })}</ul>
  </section>;
}
