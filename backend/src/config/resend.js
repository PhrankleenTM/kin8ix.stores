import { Resend } from "resend";
import { env } from "./env.js";

/** Single shared Resend client. */
export const resend = new Resend(env.RESEND_API_KEY);
export const EMAIL_FROM = env.EMAIL_FROM;
