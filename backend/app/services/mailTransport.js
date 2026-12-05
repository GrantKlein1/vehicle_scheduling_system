/**
 * Sends reservation notices through Gmail when SMTP_USER and SMTP_PASS are set.
 * Tests stay offline: NODE_ENV=test never opens a connection.
 */
import nodemailer from "nodemailer";
import logger from "../config/logger.js";

let failPredicate = () => false;
let transporter;

export function resetMailTransport() {
  failPredicate = () => false;
  transporter = undefined;
}

export function failMailFor(predicate) {
  failPredicate = typeof predicate === "function" ? predicate : () => false;
}

function gmailSettings() {
  return {
    user: (process.env.SMTP_USER || "").trim(),
    pass: (process.env.SMTP_PASS || "").trim(),
    from: (process.env.SMTP_FROM || process.env.SMTP_USER || "").trim(),
  };
}

function mailer() {
  if (!transporter) {
    const { user, pass } = gmailSettings();
    transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user, pass },
    });
  }
  return transporter;
}

export async function sendMail({ to, subject, text }) {
  if (failPredicate(to)) {
    throw new Error("Mail transport failed");
  }

  if (process.env.NODE_ENV === "test") {
    return;
  }

  const { user, pass, from } = gmailSettings();
  if (!user || !pass) {
    throw new Error("Gmail is not configured. Set SMTP_USER and SMTP_PASS.");
  }

  const info = await mailer().sendMail({
    from: `Vehicle Scheduling <${from}>`,
    to,
    subject,
    text,
  });
  logger.info(`Gmail delivered "${subject}" to ${to} (${info.messageId})`);
}
