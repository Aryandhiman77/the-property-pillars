import {ApiClientError} from "@/lib/api/client";
import {splitFieldErrors} from "@/lib/form-validation";

/** An OTP screen must not discard errors for an identity input on the previous step. */
export function verificationErrors(failure: unknown, visibleFields: Iterable<string>) {
  const normalized = failure instanceof ApiClientError
    ? Object.fromEntries(Object.entries(failure.fieldErrors).map(([key,value])=>[key.replace(/^registration\./,""),value]))
    : {};
  const {fields,general} = splitFieldErrors(normalized,visibleFields);
  const fallback = failure instanceof Error ? failure.message : "Verification could not be completed. Please try again.";
  return {fields,message:general || (Object.keys(fields).length ? "" : fallback)};
}
