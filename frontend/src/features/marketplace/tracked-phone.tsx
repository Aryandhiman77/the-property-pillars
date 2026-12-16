"use client";
import {localePrefix} from "@the-property-pillar/contracts";
import {useState} from "react";
import Link from "next/link";
import {Eye,LoaderCircle,Phone} from "lucide-react";
import {apiRequest} from "@/lib/api/client";
import {useSession} from "@/features/auth/use-session";
import css from "./tracked-phone.module.css";
export function TrackedPhone({id,kind,accountId,locale="en",masked}:{id?:string;kind?:string;accountId?:string;locale?:string;masked?:string}){
  const {session,state}=useSession();const [phone,setPhone]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const path=accountId?"/public/accounts/"+encodeURIComponent(accountId)+"/contact":"/public/contact-reveals/"+encodeURIComponent(kind||"")+"/"+encodeURIComponent(id||"");
  if(phone)return <a className={css.button} href={"tel:"+phone}><Phone size={16}/>{phone}</a>;
  if(state==="guest")return <Link className={css.button} href={`${localePrefix(locale)}/login`}><Eye size={16}/>Sign in to view mobile number</Link>;
  return <div className={css.wrapper}><button type="button" className={css.button} disabled={busy||!session} onClick={async()=>{setBusy(true);setError("");try{const result=await apiRequest<{phone:string}>(path+"?locale="+locale,{method:"POST"});setPhone(result.phone);}catch(e){setError(e instanceof Error?e.message:"Could not load contact.");}finally{setBusy(false);}}}>{busy?<LoaderCircle size={16} className={css.spinner}/>:<Eye size={16}/>} {busy?"Loading contact…":masked?masked.replace(/\d(?=\d{3})/g,"*")+" · View number":"View mobile number"}</button><small>Your name and mobile number will be shared with this contact.</small>{error&&<small role="alert">{error}</small>}</div>;
}
