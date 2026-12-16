import {useEffect, useRef, type ReactNode} from "react";
import styles from "./mobile-auth.module.css";

export function AuthSurface({page, className="", title, description, dismiss, children}: {
  page?:boolean; className?:string; title:string; description?:string; dismiss:()=>void; children:ReactNode;
}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if (!page && ref.current && !ref.current.open) ref.current.showModal();},[page]);
  if (page) return <section className={styles.inline+" "+className} aria-labelledby={title}>{children}</section>;
  return <dialog ref={ref} className={styles.dialog+" "+className} aria-labelledby={title} aria-describedby={description}
    onCancel={event=>{event.preventDefault();dismiss();}}>{children}</dialog>;
}
