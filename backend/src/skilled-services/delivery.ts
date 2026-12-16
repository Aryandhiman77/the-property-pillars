import { env } from "../config/env.js";
import { prisma as db } from "../database/prisma.js";
import { configuredSmtp } from "../services/registration-email.service.js";
import { serviceDispatch } from "./runtime.js";
import { logger } from "../utils/logger.js";
import {Prisma} from "@prisma/client";
import {completionEmailCode} from "./completion-email.js";
let lastLocationSweep=0;
const escape = (v: string) =>
  v.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export async function deliverServiceEvents(
  smtp = configuredSmtp(),
  onlyServiceId?: string,
) {
  if(Date.now()-lastLocationSweep>3600000){lastLocationSweep=Date.now();await db.user.updateMany({where:{privateLocation:{path:["expiresAt"],lte:Date.now()}},data:{privateLocation:Prisma.DbNull}});}
  const jobs = await db.$queryRaw<
    { id: string }[]
  >`UPDATE "SkilledServiceDelivery" SET "leaseUntil"=(now() AT TIME ZONE 'UTC')+interval '2 minutes',attempts=attempts+1 WHERE id IN (SELECT id FROM "SkilledServiceDelivery" WHERE "failedAt" IS NULL AND (${onlyServiceId ?? null}::text IS NULL OR "serviceId"=${onlyServiceId ?? null}) AND "nextAttempt" <= (now() AT TIME ZONE 'UTC') AND ("leaseUntil" IS NULL OR "leaseUntil" < (now() AT TIME ZONE 'UTC')) AND ("publishedAt" IS NULL OR ("sendEmail"=true AND "mailSentAt" IS NULL)) ORDER BY "createdAt" LIMIT 20 FOR UPDATE SKIP LOCKED) RETURNING id`;
  for (const { id } of jobs) {
    const job = await db.skilledServiceDelivery.findUnique({
      where: { id },
      include: {
        event: true,
        recipient: { select: { email: true, status: true } },
        service: {
          select: {
            id:true,otpNonce:true,otpExpiresAt:true,otpUsedAt:true,otpAttempts:true,acceptanceLocation:true,arrivedAt:true,
            workerId: true,
            requesterId: true,
            reference: true,
            mode: true,
            status: true,
            version: true,
            workType: true,
            worker: { select: { fullName: true } },
            requester: { select: { fullName: true } },
          },
        },
      },
    });
    if (!job) continue;
    try {
      if (!job.publishedAt) {
        const payload = {
          ...(job.event.metadata as Record<string, unknown>),
          status: job.event.toStatus,
          serverTimestamp: job.event.createdAt.valueOf(),
          notificationId: job.eventId,
        };
        for (const userId of new Set([
          job.service.workerId,
          job.service.requesterId,
        ]))
          serviceDispatch("user:" + userId, job.eventName, payload);
        serviceDispatch("user:" + job.recipientId, "notification:new", payload);
        await db.skilledServiceDelivery.update({
          where: { id },
          data: { publishedAt: new Date() },
        });
      }
      if (job.sendEmail && !job.mailSentAt) {
        const completion=completionEmailCode(job.service,job.recipientId,job.eventName);
        if (!job.recipient.email || job.recipient.status !== "ACTIVE" || job.eventName==="service:completion-code:ready"&&!completion) {
          await db.skilledServiceDelivery.update({
            where: { id },
            data: { mailSentAt: new Date() },
          });
        } else {
          if (!smtp) throw new Error("Mail unavailable");
          const origin = new URL(
              env.NEXT_PUBLIC_SITE_URL ??
                env.allowedOrigins[0] ??
                "http://localhost:3000",
            ),
            link = new URL(
              "/dashboard?view=skilled-services&service=" +
                encodeURIComponent(job.serviceId),
              origin,
            ),
            notice = String(
              (job.event.metadata as { message?: string }).message ??
                job.event.toStatus ??
                "Service update",
            ),
            subject = `${String((job.event.metadata as {title?:string}).title||"Service update")} · ${job.service.workType}`;
          const expiry=completion ? new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"}).format(completion.expiresAt) : "";
          const otpText=completion ? `\n\nService completion OTP: ${completion.code}\nExpires: ${expiry}\nShare this code with your worker only after the requested work is complete. The latest code is always available on your service page.` : "";
          const otpHtml=completion ? `<div style="padding:20px;background:#edf7f3;border-radius:12px"><p>Service completion OTP</p><strong style="font-size:32px;letter-spacing:8px">${escape(completion.code)}</strong><p>Expires: ${escape(expiry)}</p><p>Share this code only after the requested work is complete. Use the latest code shown on your service page.</p></div>` : "";
          await smtp.transport.sendMail({
            from: smtp.from,
            to: job.recipient.email,
            messageId: `<skilled-service-${id}@${origin.hostname}>`,
            subject,
            text: `The Property Pillar\n\n${notice.replaceAll(job.service.reference, job.service.workType)}\nWorker: ${job.service.worker.fullName}\nCustomer: ${job.service.requester.fullName}\n${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(job.event.createdAt)}${otpText}\n\nView your service: ${link.href}`,
            html: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#173d49"><h2>The Property Pillar</h2><p>${escape(notice.replaceAll(job.service.reference, job.service.workType))}</p><p><strong>${escape(job.service.workType)}</strong> · ${escape(job.service.worker.fullName)}</p><p>Customer: ${escape(job.service.requester.fullName)}</p><p>${escape(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(job.event.createdAt))}</p>${otpHtml}<a style="display:inline-block;padding:12px 18px;background:#164759;color:#fff;border-radius:8px;text-decoration:none" href="${escape(link.href)}">View service request</a></div>`,
          });
          await db.skilledServiceDelivery.update({
            where: { id },
            data: { mailSentAt: new Date() },
          });
        }
      }
      await db.skilledServiceDelivery.update({
        where: { id },
        data: { leaseUntil: null },
      });
    } catch {
      await db.skilledServiceDelivery.update({
        where: { id },
        data: {
          leaseUntil: null,
          nextAttempt: new Date(
            Date.now() + Math.min(720, 2 ** Math.min(job.attempts, 10)) * 60000,
          ),
          ...(job.attempts >= 10 ? { failedAt: new Date() } : {}),
        },
      });
      logger.warn("Skilled service delivery pending retry", {
        deliveryId: id,
        attempt: job.attempts,
      });
    }
  }
}
