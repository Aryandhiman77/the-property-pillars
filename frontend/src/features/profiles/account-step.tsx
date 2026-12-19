"use client";
import {createContext, useContext, type ReactNode} from "react";

export const AccountStepContext = createContext<{
  afterAbout: ReactNode; media: ReactNode; dirty: boolean;
  save: () => Promise<void>; continued: () => void; setBusy:(value:boolean)=>void;
  accountDirtyChanged?:(dirty:boolean)=>void;
  busy?:boolean;
  hideLocation?:boolean;
  canContinue?:boolean;
  role?:string;
  completion?:number;
  missingRequired?:string[];
  contactFields?:ReactNode;
  whatsapp?:{number:string;sameAsMobile:boolean|null;error?:string;choose:(same:boolean,phone:string)=>void;change:(number:string)=>void};
} | null>(null);
export const useAccountStep = () => useContext(AccountStepContext);
