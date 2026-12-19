"use client";
import {useLayoutEffect,type Dispatch,type SetStateAction} from "react";
export function useMobileListView(setGrid:Dispatch<SetStateAction<boolean>>,selected=false) {
  useLayoutEffect(()=>{if(!selected&&!new URLSearchParams(window.location.search).has("view")&&matchMedia("(max-width:900px)").matches)setGrid(false);},[setGrid,selected]);
}
