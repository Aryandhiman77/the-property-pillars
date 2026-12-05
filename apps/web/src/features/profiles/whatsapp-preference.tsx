"use client";
import {useId} from "react";
import {MessageCircle} from "lucide-react";
import {MaterialInput} from "@/components/ui/material-fields";
import {PhoneInput} from "@/components/ui/phone-input";
import {useAccountStep} from "./account-step";
import styles from "./profiles.module.css";

export function WhatsappPreference({phone,verified}:{phone:string;verified:boolean}){
  const step=useAccountStep(),id=useId();
  const value=step?.whatsapp;
  if(!value)return null;
  const required=value.sameAsMobile===true;
  return <div id="account-whatsapp-preference" className={styles.whatsappPreference}>
    {verified&&<fieldset className={styles.whatsappChoice}>
      <legend><MessageCircle size={16} aria-hidden="true"/>Do you want to use this mobile number for WhatsApp also?</legend>
      <div>{[true,false].map(same=><label key={String(same)}>
        <MaterialInput type="radio" name={id+"-same-mobile"} value={same?"yes":"no"} checked={value.sameAsMobile===same} onChange={()=>value.choose(same,phone)}/>{same?"Yes":"No"}
      </label>)}</div>
    </fieldset>}
    <div className={styles.field} id="profile-field-whatsapp"><div className={styles.fieldLabel}><label htmlFor={id+"-number"}>WhatsApp number {required?<b aria-label="required">*</b>:<small>(optional)</small>}</label></div>
      <PhoneInput id={id+"-number"} name="whatsapp" aria-label="WhatsApp number" placeholder="Enter WhatsApp number" value={value.number} required={required} readOnly={required&&verified}
        aria-invalid={Boolean(value.error)} aria-describedby={value.error?id+"-error":undefined} onChange={value.change}/>
      {required&&verified&&<small>Your verified mobile number will be used for WhatsApp.</small>}
      {value.error&&<small id={id+"-error"} role="alert">{value.error}</small>}
    </div>
  </div>;
}
