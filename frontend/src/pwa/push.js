import { api } from '../services/api.js';
import { isIOS, isStandalone } from './install.js';

/**
 * Device notifications (Web Push). Free: no SMS or WhatsApp account needed.
 * States: 'unsupported' | 'needs-install' (iPhone outside the installed app)
 *         | 'denied' | 'enabled' | 'disabled'
 */
export function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return navigator.serviceWorker.ready;
  return null;
}

export async function getPushState() {
  if (isIOS() && !isStandalone()) return 'needs-install';
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registration();
  if (!reg) return 'unsupported';
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'enabled' : 'disabled';
}

function keyToBytes(base64url) {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const toJson = (sub) => {
  const json = sub.toJSON();
  return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } };
};

/** Must be called from a click (browsers only show the permission prompt then). */
export async function enablePush() {
  if (!pushSupported()) throw new Error('المتصفح ده مش بيدعم الإشعارات.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('الإشعارات اترفضت. تقدر تفعّلها من إعدادات المتصفح.');
  const reg = await registration();
  if (!reg) throw new Error('حدّث الصفحة وجرّب تاني.');
  const { publicKey } = await api.get('/push/public-key');
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    const current = sub.options?.applicationServerKey;
    const same = current && btoa(String.fromCharCode(...new Uint8Array(current))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === publicKey;
    if (!same) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) });
  await api.post('/push/subscribe', toJson(sub));
  return 'enabled';
}

/** Re-links an existing device subscription to whoever is signed in now. */
export async function syncPush() {
  try {
    if (!pushSupported() || Notification.permission !== 'granted') return;
    const reg = await registration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) await api.post('/push/subscribe', toJson(sub));
  } catch {
    /* best effort */
  }
}

export async function disablePush() {
  try {
    const reg = await registration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) {
      await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe();
    }
  } catch {
    /* best effort */
  }
  return 'disabled';
}

/** On sign-out: stop sending this account's notifications to this device (keeps the browser permission). */
export async function unlinkPush() {
  try {
    if (!pushSupported()) return;
    const reg = await registration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) await api.post('/push/unsubscribe', { endpoint: sub.endpoint });
  } catch {
    /* best effort */
  }
}
