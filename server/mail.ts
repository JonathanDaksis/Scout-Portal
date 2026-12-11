// Outgoing email (password-reset codes, new sign-up notices) over SMTP.
// With no SMTP settings (local dev, tests) nothing is sent: the message is printed and kept in `outbox`.
import nodemailer, { type Transporter } from 'nodemailer'

export interface Mail { to: string; subject: string; text: string }

/** Messages "sent" while SMTP isn't configured. Tests read this. */
export const outbox: Mail[] = []

let transporter: Transporter | null = null

function smtp(): Transporter | null {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env
  // Tests never send real email, even when .env has Gmail settings.
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return null
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465)
    transporter = nodemailer.createTransport({
      host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS.replace(/\s+/g, '') }, // Google shows app passwords in groups of 4
    })
  }
  return transporter
}

/** True when SMTP settings are present, so emails really go out. */
export const mailConfigured = () => smtp() !== null

export async function sendMail(mail: Mail) {
  const t = smtp()
  if (!t) {
    outbox.push(mail)
    if (process.env.NODE_ENV !== 'test') {
      console.warn(`[mail] SMTP is not configured, so this email was NOT sent:\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`)
    }
    return
  }
  const from = process.env.MAIL_FROM || `Scouts Portal <${process.env.SMTP_USER}>`
  await t.sendMail({ from, ...mail })
}
