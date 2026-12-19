"use client";
import {useEffect,useState} from "react";
import {apiRequest} from "@/lib/api/client";
import type {Completion} from "./controls";

export const profileCompletionEvent="tpp:profile-completion-changed";
export function useWorkerCompletion(identity:string|undefined,enabled:boolean){
 const [state,setState]=useState<{identity:string|undefined;completion:Completion}>();
 useEffect(()=>{
  if(!enabled)return;
  const controller=new AbortController();
  let updated=false;
  const accept=(completion:Completion)=>setState(current=>current&&current.identity===identity&&JSON.stringify(current.completion)===JSON.stringify(completion)?current:{identity,completion});
  void apiRequest<Completion&{role:string}>("/profiles/completion",{signal:controller.signal}).then(value=>{if(!controller.signal.aborted&&!updated&&value.role==="BLUE_COLLAR_WORKER")accept(value);}).catch(()=>{});
  const update=(event:Event)=>{const detail=(event as CustomEvent<{role:string;completion:Completion}>).detail;if(detail?.role==="BLUE_COLLAR_WORKER"){updated=true;accept(detail.completion);}};
  window.addEventListener(profileCompletionEvent,update);
  return()=>{controller.abort();window.removeEventListener(profileCompletionEvent,update);};
 },[identity,enabled]);
 return enabled&&state&&state.identity===identity?state.completion:undefined;
}
