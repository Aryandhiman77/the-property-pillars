import {z} from "zod";
/** Blank optional query controls are absent; an explicit zero remains a real bound. */
export const optionalNumericQuery=(rule:z.ZodNumber)=>z.preprocess(value=>typeof value==="string"&&!value.trim()?undefined:value,rule.optional());
