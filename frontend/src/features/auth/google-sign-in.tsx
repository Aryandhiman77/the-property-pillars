"use client";

import Image from "next/image";
import {usePathname} from "next/navigation";
import {useLocale,useTranslations} from "next-intl";
import {googleSignInHref} from "./login-return";
import styles from "./google-sign-in.module.css";

export function GoogleSignInButton({href,disabled=false,className=""}:{href?:string;disabled?:boolean;className?:string}) {
  const locale=useLocale(),pathname=usePathname(),t=useTranslations("Site");
  return <a className={`${styles.button} ${className}`} href={href??googleSignInHref(locale,pathname)} aria-disabled={disabled||undefined}
    onClick={event=>{
      if(disabled){event.preventDefault();return;}
      if(!href)event.currentTarget.href=googleSignInHref(locale,window.location.pathname,window.location.search);
    }}><Image src="/images/google-sign-in.webp" alt="" width={20} height={20}/>{t("google")}</a>;
}
