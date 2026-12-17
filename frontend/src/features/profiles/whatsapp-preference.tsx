"use client";
import {useId} from "react";
import {MessageCircle} from "lucide-react";
import {MaterialInput} from "@/components/ui/material-fields";
import {PhoneInput} from "@/components/ui/phone-input";
import {useAccountStep} from "./account-step";
import styles from "./profiles.module.css";

export function WhatsappPreference({phone,verified,error:localError,onChange}:{phone:string;verified:boolean;error?:string;onChange?:()=>void}){
  const step=useAccountStep(),id=useId();
  const value=step?.whatsapp;
  if(!value)return null;
  const required=value.sameAsMobile===true;
  const error=localError||value.error;
  return <div id="account-whatsapp-preference" className={styles.whatsappPreference}>
    {step?.role==="BUYER"?<label><input type="checkbox" checked={value.sameAsMobile===true} onChange={event=>value.choose(event.target.checked,phone)}/> Same as mobile number</label>:verified&&<fieldset className={styles.whatsappChoice}>
      <legend><MessageCircle size={16} aria-hidden="true"/>Do you want to use this mobile number for WhatsApp also?</legend>
      <div>{[true,false].map(same=><label key={String(same)}>
        <MaterialInput type="radio" name={id+"-same-mobile"} value={same?"yes":"no"} checked={value.sameAsMobile===same} onChange={()=>{onChange?.();value.choose(same,phone);}}/>{same?"Yes":"No"}
      </label>)}</div>
    </fieldset>}
    <div className={styles.field} id="profile-field-whatsapp"><div className={styles.fieldLabel}><label htmlFor={id+"-number"}>WhatsApp number {required?<b aria-label="required">*</b>:<small>(optional)</small>}</label></div>
      <PhoneInput id={id+"-number"} name="whatsapp" aria-label="WhatsApp number" placeholder="Enter WhatsApp number" value={value.number} required={required} readOnly={required&&verified}
        aria-invalid={Boolean(error)} aria-describedby={error?id+"-error":undefined} onChange={number=>{onChange?.();value.change(number);}}/>
      {required&&verified&&<small>Your verified mobile number will be used for WhatsApp.</small>}
      {error&&<small id={id+"-error"} role="alert">{error}</small>}
    </div>
  </div>;
}
