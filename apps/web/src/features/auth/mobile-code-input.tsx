import {useState} from "react";
import styles from "./mobile-auth.module.css";

export function MobileCodeInput({invalid=false, describedBy, value, onChange}: {
  invalid?:boolean; describedBy?:string; value?:string; onChange?:(code:string)=>void;
}) {
  const [draft,setDraft]=useState("");
  const digits=value ?? draft;
  const [cursor,setCursor]=useState(0);
  return <span className={styles.otpGroup} dir="ltr">
    <input className={styles.otpInput} autoFocus name="code" type="text" inputMode="numeric"
      autoComplete="one-time-code" aria-invalid={invalid} aria-describedby={describedBy}
      value={digits} onChange={event=>{
        const value=event.currentTarget.value.replace(/\D/g,"").slice(0,6);
        setDraft(value);
        onChange?.(value);
        setCursor(Math.min(event.currentTarget.selectionStart ?? value.length,value.length));
      }} onSelect={event=>setCursor(event.currentTarget.selectionStart ?? digits.length)}/>
    <span className={styles.otpCells} aria-hidden="true">
      {Array.from({length:6},(_,index)=><span key={index} data-current={index===Math.min(cursor,5)}>{digits[index]}</span>)}
    </span>
  </span>;
}
