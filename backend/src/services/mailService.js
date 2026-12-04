import { env } from '../config/env.js';

/** Email is optional: it turns on when BREVO_API_KEY and MAIL_FROM are set. */
export function emailEnabled() {
  return Boolean(env.BREVO_API_KEY && env.MAIL_FROM) && !env.isTest;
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

/** Sends one email through Brevo's HTTP API. Never throws; resolves to true on success. */
export async function sendEmail({ to, name, subject, html, text }, { timeoutMs = 6000 } = {}) {
  if (!emailEnabled() || !to) return false;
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
