"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {LockKeyhole,Repeat2,ShieldCheck,X} from "lucide-react";
import {apiRequest,ApiClientError} from "@/lib/api/client";
import {useMarketplaceAuth} from "@/features/auth/marketplace-session";
import styles from "./admin-account-switch.module.css";
import linkStyles from "./manual-uat-link.module.css";
type Account={id:string;fullName:string;email:string|null;role:string};
const names:Record<string,string>={ADMIN:"Administrator",BUYER:"Buyer",BUILDER:"Builder",DEALER:"Property dealer",VENDOR:"Material vendor",PROFESSIONAL:"Professional",WHITE_COLLAR_SEEKER:"Job seeker",BLUE_COLLAR_WORKER:"Skilled worker"};
export function AdminAccountSwitch(){
 const [enabled,setEnabled]=useState(false),[open,setOpen]=useState(false),[accounts,setAccounts]=useState<Account[]>(),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const dialog=useRef<HTMLDialogElement>(null),auth=useMarketplaceAuth();
 useEffect(()=>{const controller=new AbortController();void apiRequest<{enabled:boolean}>("/admin/account-switch/status",{signal:controller.signal}).then(result=>setEnabled(result.enabled),()=>{});return()=>controller.abort();},[]);
 useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();},[open]);
 async function show(){setOpen(true);setError("");try{const result=await apiRequest<{accounts:Account[]}>("/admin/account-switch/accounts");setAccounts(result.accounts);}catch{setAccounts(undefined);}}
 async function unlock(event:FormEvent<HTMLFormElement>){event.preventDefault();if(busy)return;const form=event.currentTarget,values=new FormData(form);setBusy(true);setError("");try{
   const result=await apiRequest<{accounts:Account[]}>("/admin/account-switch/unlock",{method:"POST",body:{password:values.get("password"),...(values.get("identifier")?{identifier:values.get("identifier")}:{})}});
   form.reset();setAccounts(result.accounts);await auth?.refresh();
 }catch(cause){setError(cause instanceof Error?cause.message:"Could not unlock account switching.");}finally{setBusy(false);}}
 async function select(accountId:string){if(busy)return;setBusy(true);setError("");try{await apiRequest("/admin/account-switch/select",{method:"POST",body:{accountId}});window.location.assign("/dashboard");}catch(cause){if(cause instanceof ApiClientError&&cause.status===401)setAccounts(undefined);setError(cause instanceof Error?cause.message:"Could not switch accounts.");setBusy(false);}}
 if(!enabled){
   // eslint-disable-next-line @next/next/no-html-link-for-pages -- Local-only UAT HTML is served outside the Next router.
   return process.env.NODE_ENV==="development"?<a className={linkStyles.link} href="/__uat" title="Switch account"><Repeat2 size={16}/><span>Switch account</span></a>:null;
 }
 return <><button type="button" className={linkStyles.link} onClick={()=>void show()} aria-haspopup="dialog"><Repeat2 size={16}/><span>Switch account</span></button>
 {open&&<dialog ref={dialog} className={styles.dialog} aria-labelledby="account-switch-heading" onClose={()=>{setOpen(false);setError("");}} onCancel={event=>{if(busy)event.preventDefault();}}>
  <div className={styles.panel}><header><div><ShieldCheck size={23}/><h2 id="account-switch-heading">Switch account</h2></div><button type="button" aria-label="Close account switcher" disabled={busy} onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
  {accounts?<><p className={styles.note}>Administrator verified. Choose an account to open its dashboard. Access expires after 20 minutes.</p><div className={styles.accounts}>{accounts.map(account=><button key={account.id} type="button" disabled={busy} onClick={()=>void select(account.id)}><strong>{names[account.role]??account.role}</strong><span>{account.fullName}</span><small>{account.email}</small></button>)}</div><button type="button" className={styles.lock} disabled={busy} onClick={async()=>{setBusy(true);try{await apiRequest("/admin/account-switch/lock",{method:"POST"});setAccounts(undefined);}finally{setBusy(false);}}}><LockKeyhole size={15}/>Lock account switching</button></>:
  <form className={styles.form} onSubmit={event=>void unlock(event)}><p>Enter the administrator password. You will be signed in as admin before choosing another account.</p><label>Admin password<input name="password" type="password" autoComplete="current-password" required autoFocus disabled={busy}/></label><details><summary>Use another administrator login</summary><label>Email or username<input name="identifier" autoComplete="username" disabled={busy}/></label></details><button type="submit" className={styles.primary} disabled={busy}>{busy?"Verifying...":"Unlock and sign in as admin"}</button></form>}
  {error&&<p className={styles.error} role="alert">{error}</p>}</div>
 </dialog>}</>;
}
