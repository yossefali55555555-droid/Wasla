import { env } from '../config/env.js';
import { AppSetting, PushSubscription, User } from '../models/index.js';
import { generateVapidKeys, sendPush } from './webPush.js';
import { emailEnabled, renderEmail, sendEmail } from './mailService.js';

/**
 * Delivers a notification outside the site: web push to every registered
 * device of the user, plus an email when email is set up and the user keeps
 * email notifications on. Never throws and never takes longer than ~6s.
 */

let vapidPromise = null;
export function getVapidKeys() {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    return Promise.resolve({ publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY });
  }
  if (!vapidPromise) {
    vapidPromise = (async () => {
      // Generated once and shared by every server instance through MongoDB.
      const fresh = generateVapidKeys();
      const doc = await AppSetting.findOneAndUpdate(
        { key: 'vapid' },
        { $setOnInsert: { key: 'vapid', value: fresh } },
        { upsert: true, new: true }
      ).lean();
      return doc.value;
    })().catch((error) => {
      vapidPromise = null;
      throw error;
    });
  }
  return vapidPromise;
}

/** Kicker + heading + button for a notification, from where its link goes. */
export function emailContext(link = '') {
  const l = String(link);
  if (/messages|#chat/.test(l)) return { kicker: 'رسالة جديدة', heading: 'عندك رسالة على طلب', button: 'اقرا الرسالة ورد' };
  if (/\/orders?\//.test(l) || /\/orders(\?|$)/.test(l)) return { kicker: 'الطلبات', heading: 'تحديث على طلب', button: 'افتح الطلب' };
  if (/price/.test(l)) return { kicker: 'الأسعار', heading: 'طلب تغيير سعر', button: 'راجع الأسعار' };
  if (/offers/.test(l)) return { kicker: 'العروض', heading: 'تحديث على العروض', button: 'افتح العروض' };
  if (/accounts|users/.test(l)) return { kicker: 'الحسابات', heading: 'تحديث على الحسابات', button: 'افتح الحسابات' };
  if (/shortage/.test(l)) return { kicker: 'العجز', heading: 'فيه عجز في تسليم', button: 'افتح التفاصيل' };
  return { kicker: 'إشعار', heading: 'عندك إشعار جديد', button: 'افتح في وصلة' };
}

const absolute = (link) => (link && link.startsWith('/') ? `${env.APP_URL}${link}` : link || env.APP_URL);

async function pushToUsers(userIds, message, link) {
  const subs = await PushSubscription.find({ user: { $in: userIds } }).lean();
  if (subs.length === 0) return;
  const vapid = await getVapidKeys();
  const payload = { title: 'وصلة', body: message.slice(0, 300), url: link || '/', tag: link || 'wasla' };
  const results = await Promise.all(subs.map((sub) => sendPush(sub, payload, { vapid, subject: env.VAPID_SUBJECT })));
  const gone = subs.filter((_, i) => results[i].gone).map((s) => s._id);
  if (gone.length) await PushSubscription.deleteMany({ _id: { $in: gone } });
}

async function emailUsers(userIds, message, link) {
  if (!emailEnabled()) return;
  const users = await User.find({ _id: { $in: userIds }, status: 'approved', emailNotifications: { $ne: false } })
    .select('email name')
    .lean();
  await Promise.all(
    users.map((u) =>
      sendEmail({
        to: u.email,
        name: u.name,
        subject: `وصلة | ${message.length > 70 ? `${message.slice(0, 67)}…` : message}`,
        text: `${message}\n\n${absolute(link)}`,
        html: renderEmail({
          ...(({ kicker, heading }) => ({ kicker, heading }))(emailContext(link)),
          name: u.name,
          message,
          preheader: message,
          buttonLabel: emailContext(link).button,
          buttonUrl: absolute(link),
          footer: 'بتوصلك الرسالة دي عشان الإشعارات بالإيميل شغالة في حسابك. تقدر تقفلها من «حسابي».'
        })
      })
    )
  );
}

export async function deliverOutbound(userIds, message, link = '') {
  if (env.isTest || !userIds || userIds.length === 0) return;
  const ids = userIds.map((id) => id.toString());
  const work = Promise.allSettled([pushToUsers(ids, message, link), emailUsers(ids, message, link)]).then((results) =>
    results.forEach((r) => r.status === 'rejected' && console.error('[outbound] failed:', r.reason?.message))
  );
  // Serverless functions stop after the response, so wait, but never block the action for long.
  await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 6500))]);
}
