import crypto from 'node:crypto';

/**
 * Minimal Web Push sender (no external packages):
 *  - payload encryption: RFC 8291 (aes128gcm, RFC 8188)
 *  - sender identity: VAPID, RFC 8292 (ES256 JWT)
 */

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (str) => Buffer.from(String(str), 'base64url');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

/** New VAPID key pair as base64url (public = 65-byte uncompressed point, private = 32-byte d). */
export function generateVapidKeys() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pub = publicKey.export({ format: 'jwk' });
  const priv = privateKey.export({ format: 'jwk' });
  return {
    publicKey: b64u(Buffer.concat([Buffer.from([4]), fromB64u(pub.x), fromB64u(pub.y)])),
    privateKey: priv.d
  };
}

function vapidPrivateKeyObject({ publicKey, privateKey }) {
  const raw = fromB64u(publicKey);
  if (raw.length !== 65 || raw[0] !== 4) throw new Error('Invalid VAPID public key.');
  return crypto.createPrivateKey({
    format: 'jwk',
    key: { kty: 'EC', crv: 'P-256', d: privateKey, x: b64u(raw.subarray(1, 33)), y: b64u(raw.subarray(33, 65)) }
  });
}

/** VAPID Authorization header value for one push service origin. */
export function vapidAuthorization(endpoint, vapid, subject, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const header = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject }));
  const data = `${header}.${claims}`;
  const signature = crypto.sign('sha256', Buffer.from(data), { key: vapidPrivateKeyObject(vapid), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${data}.${b64u(signature)}, k=${vapid.publicKey}`;
}

/** Encrypts a payload for one subscription (single aes128gcm record). */
export function encryptPayload(payload, { p256dh, auth }, { salt = crypto.randomBytes(16), ecdh = null } = {}) {
  const uaPublic = fromB64u(p256dh);
  const authSecret = fromB64u(auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('Invalid subscription key.');
  if (authSecret.length < 16) throw new Error('Invalid subscription auth secret.');

  const local = ecdh || crypto.createECDH('prime256v1');
  if (!ecdh) local.generateKeys();
  const asPublic = local.getPublicKey();
  const sharedSecret = local.computeSecret(uaPublic);

  // RFC 8291 §3.4 key derivation
  const prkKey = hmac(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]);
  const ikm = hmac(prkKey, keyInfo);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);

  const plaintext = Buffer.concat([Buffer.from(payload), Buffer.from([2])]); // 0x02 = last record
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);

  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, body]);
}

/** Push services that browsers use. Endpoints anywhere else are refused (no SSRF). */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];

export function isAllowedEndpoint(endpoint) {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

/**
 * Sends one push. Resolves to { ok, gone, status }. `gone` means the
 * subscription expired and should be deleted.
 */
export async function sendPush(subscription, payload, { vapid, subject, ttl = 86400, urgency = 'high', timeoutMs = 5000 }) {
  if (!isAllowedEndpoint(subscription.endpoint)) return { ok: false, gone: true, status: 0 };
  const body = encryptPayload(JSON.stringify(payload), subscription.keys);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: vapidAuthorization(subscription.endpoint, vapid, subject),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(ttl),
        Urgency: urgency
      },
      body,
      signal: controller.signal,
      redirect: 'error'
    });
    return { ok: res.status >= 200 && res.status < 300, gone: res.status === 404 || res.status === 410, status: res.status };
  } catch (error) {
    return { ok: false, gone: false, status: 0, error: error.message };
  } finally {
    clearTimeout(timer);
  }
}
