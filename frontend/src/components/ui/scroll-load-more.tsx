"use client";
import {useEffect,useRef} from "react";
export function ScrollLoadMore({load,busy,error}:{load:(()=>void)|null;busy:boolean;error?:string}){
  const marker=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!load||busy||error||!marker.current)return;
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))load();},{rootMargin:"150px"});
    observer.observe(marker.current);return()=>observer.disconnect();
  },[load,busy,error]);
  return <div ref={marker} style={{minHeight:1}}>{busy&&<p role="status">Loading more profiles…</p>}</div>;
}

