"use client";

import {useLocale} from "next-intl";
import {loanQuoteStatus, ratesReviewedOn, type LoanQuoteDates} from "@/config/home-loan-rates";
import styles from "./home-loan-guide.module.css";

export function LoanQuoteSource({quote, now, href, label, tabIndex, showMetadata = true}: {quote: LoanQuoteDates; now: Date; href: string; label: string; tabIndex?: number; showMetadata?: boolean}) {
  const locale = useLocale();
  const formatter = new Intl.DateTimeFormat(locale, {dateStyle: "medium", timeZone: "Asia/Kolkata"});
  const date = (value: string) => {
    const parsed = new Date(value + "T00:00:00+05:30");
    return Number.isFinite(parsed.getTime()) ? formatter.format(parsed) : "Not stated";
  };
  const status = loanQuoteStatus(quote, now);
  return <div className={styles.quoteSource}>
    {showMetadata && <><span className={styles.quoteStatus} data-status={status}>
      {status === "expired" ? "Expired — check latest terms" : status === "review" ? "Bank confirmation needed" : "Recently checked · indicative"}
    </span>
    <small>{quote.checkedOn ? "Source checked" : "Previously recorded"}: {date(quote.checkedOn ?? ratesReviewedOn)}</small>
    <small>Validity: {quote.validThrough ? date(quote.validThrough) : "Not stated by source"}</small></>}
    <a href={href} target="_blank" rel="noopener noreferrer" tabIndex={tabIndex}>{label} ↗</a>
  </div>;
}
