"use client";

import {useLayoutEffect} from 'react';
import {usePathname} from 'next/navigation';
import {captureListingPosition,currentListingEntry,flushListingPositions,listingNavigationEvent,listingPosition} from '@/lib/listing-navigation';

/** One scroll owner above route boundaries, including native pagination history. */
export function ListingScrollRestoration(){
  const pathname=usePathname();
  useLayoutEffect(()=>{
    const mountedPath=window.location.pathname;
    let entry=currentListingEntry(),restoring=false,navigating=false,frame=0,cancelRestore=()=>{};
    const previousMode=history.scrollRestoration;
    history.scrollRestoration='manual';

    function restore(){
      cancelRestore();
      const saved=listingPosition(entry.id);
      if(saved?.y===undefined){
        if(!window.location.hash)window.scrollTo({top:0,left:0,behavior:'instant'});
        return;
      }
      restoring=true;
      let stopped=false,raf=0;
      const cancel=()=>{
        stopped=true;restoring=false;cancelAnimationFrame(raf);
        clearTimeout(timeout);observer.disconnect();mutations.disconnect();
      };
      cancelRestore=cancel;
      const apply=(fallback=false)=>{
        if(stopped)return;
        const anchor=saved.anchor?document.querySelectorAll<HTMLElement>(`[data-listing-id="${CSS.escape(saved.anchor.id)}"]`)[saved.anchor.occurrence]:undefined;
        if(saved.anchor&&!anchor&&!fallback)return;
        const top=anchor&&saved.anchor?window.scrollY+anchor.getBoundingClientRect().top-saved.anchor.top:saved.y!;
        if(!fallback&&document.documentElement.scrollHeight-innerHeight<top-2)return;
        window.scrollTo({top,left:0,behavior:'instant'});
        raf=requestAnimationFrame(()=>{if(!stopped){cancel();save();}});
      };
      const schedule=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>apply());};
      const observer=new ResizeObserver(schedule);
      observer.observe(document.body);
      const mutations=new MutationObserver(schedule);
      mutations.observe(document.body,{childList:true,subtree:true});
      const timeout=setTimeout(()=>apply(true),5000);
      raf=requestAnimationFrame(()=>{raf=requestAnimationFrame(()=>apply());});
    }

    function save(){
      if(restoring||navigating||window.location.pathname!==mountedPath||currentListingEntry().id!==entry.id)return;
      captureListingPosition(entry);
    }
    const change=()=>{
      // popstate fires before React switches routes. Never save the outgoing
      // page's DOM or scroll into the incoming listing's snapshot.
      if(window.location.pathname!==mountedPath)return;
      const next=currentListingEntry();
      if(next.id===entry.id){entry=next;return;}
      cancelRestore();navigating=false;entry=next;restore();
    };
    const scroll=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(save);};
    const leave=()=>{save();flushListingPositions();};
    const user=()=>cancelRestore();
    const navigationTarget=(event:MouseEvent|PointerEvent)=>{
      if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return false;
      const link=event.target instanceof Element?event.target.closest<HTMLAnchorElement>('a[href]'):null;
      if(!link||link.hasAttribute('download')||link.target&&link.target!=='_self')return false;
      const target=new URL(link.href,window.location.href);
      return target.origin===location.origin&&(target.pathname!==location.pathname||target.search!==location.search);
    };
    const prepare=(event:MouseEvent|PointerEvent)=>{
      cancelRestore();
      if(navigating)return;
      leave();
      // Next's focus/scroll handling can run before it commits the new URL.
      // Freeze the departing listing at the link action, before that scroll.
      if(navigationTarget(event))navigating=true;
    };
    const click=(event:MouseEvent)=>{
      if(!navigationTarget(event))navigating=false;
      prepare(event);
    };
    restore();
    window.addEventListener('popstate',change);
    window.addEventListener(listingNavigationEvent,change);
    window.addEventListener('scroll',scroll,{passive:true});
    window.addEventListener('pagehide',leave);
    document.addEventListener('click',click,true);
    document.addEventListener('pointerdown',prepare,true);
    window.addEventListener('wheel',user,{passive:true});
    window.addEventListener('touchstart',user,{passive:true});
    return()=>{
      cancelAnimationFrame(frame);
      // An incomplete restoration must not replace the saved anchor.
      leave();cancelRestore();history.scrollRestoration=previousMode;
      window.removeEventListener('popstate',change);
      window.removeEventListener(listingNavigationEvent,change);
      window.removeEventListener('scroll',scroll);
      window.removeEventListener('pagehide',leave);
      document.removeEventListener('click',click,true);
      document.removeEventListener('pointerdown',prepare,true);
      window.removeEventListener('wheel',user);
      window.removeEventListener('touchstart',user);
    };
  },[pathname]);
  return null;
}
