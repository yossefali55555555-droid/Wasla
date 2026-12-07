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

const NAVY = '#003c6c';
const BLUE = '#00549c';
const GOLD = '#fccc00';
const INK = '#13202e';
const MUTED = '#5b6b7c';

/**
 * Right-to-left branded email, table-based so it renders the same in Gmail,
 * Outlook and phone mail apps. Images are optional (the logo has alt text and
 * the header still reads "وصلة" when images are blocked).
 *
 * { heading, message, name, buttonLabel, buttonUrl, footer, preheader,
 *   kicker: small label above the heading, details: [[label, value]],
 *   note: highlighted box under the message }
 */
export function renderEmail({ heading, message, name, buttonLabel, buttonUrl, footer, preheader, kicker, details, note }) {
  const appUrl = String(env.APP_URL || '').replace(/\/$/, '');
  const logo = appUrl ? `${appUrl}/images/wasla-logo-icon.png` : '';
  const pre = preheader || message || heading || '';
  const paragraphs = String(message || '')
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.9;color:${INK}">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  const rows = (details || [])
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(
      ([k, v], i) =>
        `<tr><td style="padding:10px 14px;font-size:14px;color:${MUTED};${i ? 'border-top:1px solid #e6ebf1;' : ''}white-space:nowrap">${escapeHtml(k)}</td><td style="padding:10px 14px;font-size:15px;color:${INK};font-weight:700;${i ? 'border-top:1px solid #e6ebf1;' : ''}">${escapeHtml(v)}</td></tr>`
    )
    .join('');
  const detailsTable = rows
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e6ebf1;border-radius:10px;border-collapse:separate;margin:4px 0 18px;background:#f8fafc">${rows}</table>`
    : '';
  const noteBox = note
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr><td style="background:#fff8db;border-right:4px solid ${GOLD};border-radius:8px;padding:12px 14px;font-size:14px;line-height:1.8;color:#5c4a00">${escapeHtml(note)}</td></tr></table>`
    : '';
  const button = buttonUrl
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 6px"><tr><td style="border-radius:10px;background:${BLUE}" bgcolor="${BLUE}"><a href="${escapeHtml(buttonUrl)}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;font-family:Tahoma,Arial,sans-serif">${escapeHtml(buttonLabel || 'افتح وصلة')}</a></td></tr></table>
<p style="margin:10px 0 0;font-size:12px;line-height:1.7;color:${MUTED}">لو الزرار مش شغال، انسخ اللينك ده وافتحه في المتصفح:<br><a href="${escapeHtml(buttonUrl)}" style="color:${BLUE};word-break:break-all;direction:ltr;unicode-bidi:embed">${escapeHtml(buttonUrl)}</a></p>`
    : '';

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(heading || 'وصلة')}</title>
</head>
<body style="margin:0;padding:0;background:#eef2f6;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#eef2f6">${escapeHtml(String(pre).slice(0, 140))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6" bgcolor="#eef2f6">
<tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" style="max-width:580px;font-family:Tahoma,'Segoe UI',Arial,sans-serif;text-align:right">

<tr><td style="background:${NAVY};border-radius:14px 14px 0 0;padding:18px 24px" bgcolor="${NAVY}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:22px;font-weight:700;color:#ffffff">${logo ? `<img src="${escapeHtml(logo)}" width="40" height="22" alt="" style="vertical-align:middle;border:0;margin-left:10px;background:#ffffff;border-radius:6px;padding:4px">` : ''}وصلة</td>
<td align="left" style="font-size:12px;color:#b9cde0">مواد البناء من المورد للموقع</td>
</tr></table>
</td></tr>
<tr><td style="height:4px;background:${GOLD};line-height:4px;font-size:0" bgcolor="${GOLD}">&nbsp;</td></tr>

<tr><td style="background:#ffffff;padding:28px 24px 24px" bgcolor="#ffffff">
${kicker ? `<p style="margin:0 0 6px;font-size:13px;font-weight:700;color:${BLUE}">${escapeHtml(kicker)}</p>` : ''}
${heading ? `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.5;color:${INK}">${escapeHtml(heading)}</h1>` : ''}
${name ? `<p style="margin:0 0 12px;font-size:16px;color:${INK}">أهلًا ${escapeHtml(name)}،</p>` : ''}
${paragraphs}
${detailsTable}
${noteBox}
${button}
</td></tr>

<tr><td style="background:#f8fafc;border-top:1px solid #e6ebf1;border-radius:0 0 14px 14px;padding:16px 24px" bgcolor="#f8fafc">
${footer ? `<p style="margin:0 0 8px;font-size:12px;line-height:1.8;color:${MUTED}">${escapeHtml(footer)}</p>` : ''}
<p style="margin:0;font-size:12px;color:${MUTED}">وصلة${appUrl ? ` · <a href="${escapeHtml(appUrl)}" style="color:${BLUE};text-decoration:none">افتح الموقع</a>` : ''}</p>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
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
