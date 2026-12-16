import type {SkilledWorkerService} from "@prisma/client";
import {env} from "../config/env.js";
import {activeStatuses,otpCode} from "./security.js";
import {completionCodeReady} from "./arrival.js";

type MailService=Pick<SkilledWorkerService,"id"|"requesterId"|"workerId"|"mode"|"status"|"arrivedAt"|"acceptanceLocation"|"otpNonce"|"otpExpiresAt"|"otpUsedAt"|"otpAttempts">;
/** Resolve secrets at delivery time; never store an OTP in events or socket
 * notifications, and never address a worker's email with a customer code. */
export function completionEmailCode(service:MailService,recipientId:string,eventName:string) {
  if(eventName!=="service:completion-code:ready"||recipientId!==service.requesterId||!activeStatuses.includes(service.status)||!completionCodeReady(service)||!service.otpNonce||!service.otpExpiresAt||service.otpExpiresAt.valueOf()<=Date.now()||service.otpUsedAt||service.otpAttempts>=env.SKILLED_WORKER_OTP_MAX_ATTEMPTS)return;
  return {code:otpCode(service,service.otpNonce),expiresAt:service.otpExpiresAt};
}
