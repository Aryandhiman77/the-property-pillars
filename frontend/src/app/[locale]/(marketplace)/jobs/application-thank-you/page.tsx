import Link from "next/link";
import {CheckCircle2} from "lucide-react";
import {localePrefix} from "@the-property-pillar/contracts";
import {setRequestLocale} from "next-intl/server";
import {notFound} from "next/navigation";
import {isAppLocale} from "@/i18n/config";
import {MarketplaceShell} from "@/features/marketplace/marketplace-shell";
import styles from "@/features/jobs/job-application.module.css";
export default async function ApplicationThankYou({params}:{params:Promise<{locale:string}>}){
 const {locale}=await params;if(!isAppLocale(locale))notFound();setRequestLocale(locale);
 return <MarketplaceShell><section className={styles.page}><div className={styles.thanks} role="status"><CheckCircle2 size={48} aria-hidden="true"/><h1>Thank you for applying!</h1><p>Your application and résumé have been submitted successfully.</p><Link className="market-button" href={localePrefix(locale)+"/jobs"}>Browse more jobs</Link><Link href={localePrefix(locale)+"/dashboard?view=jobApplications"}>View my applications</Link></div></section></MarketplaceShell>;
}
