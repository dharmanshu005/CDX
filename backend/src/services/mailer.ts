import nodemailer from "nodemailer";
import { config } from "../config";

export async function sendAlertEmail(
  to: string,
  subject: string,
  text: string
): Promise<boolean> {
  if (!config.smtp.host) {
    console.log(`[mailer:dev] to=${to} subject=${subject} body=${text}`);
    return false;
  }
  const transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user
      ? { user: config.smtp.user, pass: config.smtp.pass }
      : undefined,
  });
  await transporter.sendMail({
    from: config.smtp.from,
    to,
    subject,
    text,
  });
  return true;
}
