"use client";
import {createContext, useContext, type ReactNode} from "react";

export const AccountStepContext = createContext<{
  afterAbout: ReactNode; media: ReactNode; dirty: boolean;
  save: () => Promise<void>; continued: () => void; setBusy:(value:boolean)=>void;
  hideLocation?:boolean;
  whatsapp?:{number:string;sameAsMobile:boolean|null;error?:string;choose:(same:boolean,phone:string)=>void;change:(number:string)=>void};
} | null>(null);
export const useAccountStep = () => useContext(AccountStepContext);
