import {prisma} from "../database/prisma.js";

export const registrationPhoneMessage = "This mobile number is already linked to another account.";

export async function registrationPhoneInUse(phone: string, own: {userId?: string; googleSubject?: string} = {}) {
  return Boolean(await prisma.user.findFirst({where: {
    OR: [{phone}, {pendingRegistrationPhone: phone}],
    ...(own.userId ? {id: {not: own.userId}} : {}),
    ...(own.googleSubject ? {AND: [{OR: [{googleSubject: null}, {googleSubject: {not: own.googleSubject}}]}]} : {}),
  }, select: {id: true}}));
}
