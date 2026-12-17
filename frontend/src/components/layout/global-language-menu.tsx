"use client";
import {useEffect,useState} from "react";
import {usePathname} from "next/navigation";
import {LocaleMenu} from "./locale-menu";
import styles from "./locale-menu.module.css";
export function GlobalLanguageMenu(){
 const path=usePathname();
 const [hasMenu,setHasMenu]=useState(true);
 useEffect(()=>{
  let frame=0;
  const update=()=>{frame=0;setHasMenu([...document.querySelectorAll("[data-language-selector]")].some(menu=>!menu.closest("[data-global-language-menu]")));};
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  const observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true});update();
  return()=>{cancelAnimationFrame(frame);observer.disconnect();};
 },[path]);
 return hasMenu?null:<aside data-global-language-menu className={styles.globalMenu}><LocaleMenu/></aside>;
}
