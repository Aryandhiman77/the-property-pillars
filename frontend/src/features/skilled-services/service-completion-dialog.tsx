"use client";
import {useRef,type ClipboardEvent} from "react";
import Dialog from "@mui/material/Dialog";
import {X,ShieldCheck} from "lucide-react";
import ui from "./service-request-ui.module.css";
export function ServiceCompletionDialog({open,code,onCode,busy,error,onClose,onComplete}:{open:boolean;code:string;onCode:(value:string)=>void;busy:boolean;error:string;onClose:()=>void;onComplete:()=>void}){
 const inputs=useRef<Array<HTMLInputElement|null>>([]);
 function fill(event:ClipboardEvent<HTMLInputElement>,index:number){
  const value=event.clipboardData.getData("text").replace(/\D/g,"").slice(0,6);
  if(!value)return;event.preventDefault();
  const next=code.padEnd(6," ").split("");value.split("").forEach((digit,offset)=>{if(index+offset<6)next[index+offset]=digit;});
  onCode(next.join("").trimEnd());inputs.current[Math.min(index+value.length,5)]?.focus();
 }
 return <Dialog open={open} onClose={()=>{if(!busy)onClose();}} fullWidth maxWidth="xs" aria-labelledby="completion-otp-title" slotProps={{paper:{className:ui.otpDialog}}}>
  <form onSubmit={event=>{event.preventDefault();if(/^[0-9]{6}$/.test(code)&&!busy)onComplete();}}>
   <button type="button" className={ui.otpClose} aria-label="Close completion OTP" disabled={busy} onClick={onClose}><X size={21}/></button>
   <ShieldCheck className={ui.otpSymbol} size={36}/><h2 id="completion-otp-title">Complete service</h2>
   <p>Ask the customer for their 6-digit completion OTP after finishing the work.</p>
   <fieldset className={ui.otpField}><legend>Completion OTP</legend><div className={ui.otpDigits}>{Array.from({length:6},(_,index)=><input key={index} ref={node=>{inputs.current[index]=node;}} autoFocus={index===0} aria-label={"Completion OTP digit "+(index+1)} value={code[index]?.trim()||""} inputMode="numeric" pattern="[0-9]*" autoComplete={index===0?"one-time-code":"off"} maxLength={6} disabled={busy} aria-invalid={Boolean(error)} aria-describedby={error?"completion-otp-error":undefined} onPaste={event=>fill(event,index)} onChange={event=>{
    const value=event.target.value.replace(/\D/g,"");
    if(value.length>1){onCode(value.slice(0,6));inputs.current[Math.min(value.length,5)]?.focus();return;}
    const digits=code.padEnd(6," ").split("");digits[index]=value||" ";onCode(digits.join("").trimEnd());if(value)inputs.current[Math.min(index+1,5)]?.focus();
   }} onKeyDown={event=>{
    if(event.key==="Backspace"&&!code[index]?.trim()){event.preventDefault();const previous=Math.max(0,index-1),digits=code.padEnd(6," ").split("");digits[previous]=" ";onCode(digits.join("").trimEnd());inputs.current[previous]?.focus();}
    if(event.key==="ArrowLeft"){event.preventDefault();inputs.current[Math.max(0,index-1)]?.focus();}
    if(event.key==="ArrowRight"){event.preventDefault();inputs.current[Math.min(5,index+1)]?.focus();}
   }}/>)}</div></fieldset>
   {error&&<p id="completion-otp-error" role="alert" className={ui.error}>{error}</p>}
   <button type="submit" className={ui.primary} disabled={busy||!/^[0-9]{6}$/.test(code)}>{busy?"Verifying…":"Verify OTP & complete"}</button>
  </form>
 </Dialog>;
}
