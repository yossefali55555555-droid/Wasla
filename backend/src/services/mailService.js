import { env } from '../config/env.js';

const gmailConfigured = () => Boolean(env.GMAIL_USER && env.GMAIL_APP_PASSWORD);
const brevoConfigured = () => Boolean(env.BREVO_API_KEY && env.MAIL_FROM);

/** Email is optional: on when Gmail (GMAIL_USER + GMAIL_APP_PASSWORD) or Brevo is set. */
export function emailEnabled() {
  return (gmailConfigured() || brevoConfigured()) && !env.isTest;
}

// One SMTP transport per server instance; nodemailer is loaded only when Gmail is used.
let gmailTransport = null;
async function getGmailTransport() {
  if (!gmailTransport) {
    const { default: nodemailer } = await import('nodemailer');
    gmailTransport = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD },
      connectionTimeout: 6000,
      greetingTimeout: 6000,
      socketTimeout: 8000
    });
  }
  return gmailTransport;
}

async function sendWithGmail({ to, name, subject, html, text }) {
  const transport = await getGmailTransport();
  // Gmail always sends as the signed-in account, so the sender is GMAIL_USER.
  await transport.sendMail({
    from: { name: env.MAIL_FROM_NAME, address: env.GMAIL_USER },
    to: name ? { name, address: to } : to,
    subject,
    text: text || subject,
    html
  });
  return true;
}

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Simple right-to-left email with one message and one button. */
export function renderEmail({ heading, message, buttonLabel, buttonUrl, footer }) {
  const button = buttonUrl
    ? `<p style="margin:24px 0"><a href="${escapeHtml(buttonUrl)}" style="background:#00549c;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:700;display:inline-block">${escapeHtml(buttonLabel || 'افتح وصلة')}</a></p>`
    : '';
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><body style="margin:0;background:#f3f5f8;font-family:Tahoma,Arial,sans-serif;color:#13202e">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<div style="background:#003c6c;color:#ffffff;padding:14px 20px;border-radius:12px 12px 0 0;font-size:20px;font-weight:700">وصلة</div>
<div style="background:#ffffff;padding:22px 20px;border-radius:0 0 12px 12px;line-height:1.8;font-size:16px">
${heading ? `<h1 style="font-size:19px;margin:0 0 12px">${escapeHtml(heading)}</h1>` : ''}
<p style="margin:0">${escapeHtml(message)}</p>
${button}
${footer ? `<p style="color:#667085;font-size:13px;margin:16px 0 0">${escapeHtml(footer)}</p>` : ''}
</div></div></body></html>`;
}

/** Sends one email (Gmail first, else Brevo). Never throws; resolves to true on success. */
export async function sendEmail({ to, name, subject, html, text }, { timeoutMs = 6000 } = {}) {
  if (!emailEnabled() || !to) return false;
  if (gmailConfigured()) {
    try {
      return await sendWithGmail({ to, name, subject, html, text });
    } catch (error) {
      // Never log credentials; the error code is enough (e.g. EAUTH = wrong app password).
      console.error('[mail] Gmail sending failed:', error.code || '', error.responseCode || '', String(error.message || '').slice(0, 120));
      return false;
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: env.MAIL_FROM, name: env.MAIL_FROM_NAME },
        to: [{ email: to, ...(name ? { name } : {}) }],
        subject,
        htmlContent: html,
        textContent: text || subject
      }),
      signal: controller.signal
    });
    if (!res.ok) console.error('[mail] Brevo refused the email:', res.status);
    return res.ok;
  } catch (error) {
    console.error('[mail] sending failed:', error.message);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
