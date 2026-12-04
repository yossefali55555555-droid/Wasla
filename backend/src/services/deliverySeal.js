import crypto from 'node:crypto';
import { env } from '../config/env.js';

import { orderLines } from './orderItems.js';

export const SEAL_VERSION = 2;

/** Distance from the site (beyond the GPS accuracy) that counts as "far". */
export const FAR_FROM_SITE_KM = 1;

/** Random 4-digit PIN, including leading zeros. */
export function generateDeliveryPin() {
  return String(crypto.randomInt(0, 10000)).padStart(4, '0');
}

export function samePin(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

function sealKey() {
  // A separate secret is preferred; the session secret is the fallback so the
  // feature works with the current Vercel settings. Never stored in the DB, so
  // someone with database access alone cannot forge a matching seal.
  return process.env.DELIVERY_SEAL_SECRET || env.SESSION_SECRET;
}

/** Canonical, order-stable payload of everything that proves the delivery. */
export function sealPayload(order, images) {
  return (order.deliverySealVersion || SEAL_VERSION) === 1 ? sealPayloadV1(order, images) : sealPayloadV2(order, images);
}

function common(order, { signature, photo }) {
  const loc = order.deliveryCheck?.location?.coordinates;
  return [
    order.driverName,
    order.deliveryNote || '',
    new Date(order.deliveredAt).toISOString(),
    order.originalTotal,
    order.finalInvoice,
    Boolean(order.hasShortage),
    order.shortageAmount || 0,
    Boolean(order.deliveryCheck?.pinVerified),
    loc ? [loc[0], loc[1]] : null,
    order.deliveryCheck?.distanceKm ?? null,
    signature ? sha256(signature) : null,
    photo ? sha256(photo) : null
  ];
}

// v2: multi-item orders (cart). Every line's snapshot and delivered quantity is sealed.
function sealPayloadV2(order, images) {
  return JSON.stringify([
    2,
    order._id.toString(),
    (order.contractor._id || order.contractor).toString(),
    (order.supplier._id || order.supplier).toString(),
    orderLines(order).map((l) => [
      l._id.toString(),
      (l.offer?._id || l.offer).toString(),
      l.itemName,
      l.unit,
      l.unitPrice,
      l.quantity,
      l.lineTotal,
      l.deliveredQuantity ?? null,
      l.finalLine ?? null,
      l.shortageQuantity || 0,
      l.shortageAmount || 0
    ]),
    ...common(order, images)
  ]);
}

// v1: single-item orders sealed before the cart existed.
function sealPayloadV1(order, { signature, photo }) {
  const loc = order.deliveryCheck?.location?.coordinates;
  return JSON.stringify([
    1,
    order._id.toString(),
    (order.contractor._id || order.contractor).toString(),
    (order.supplier._id || order.supplier).toString(),
    order.itemName,
    order.unit,
    order.unitPrice,
    order.quantity,
    order.originalTotal,
    order.driverName,
    order.deliveredQuantity,
    order.deliveryNote || '',
    new Date(order.deliveredAt).toISOString(),
    order.finalInvoice,
    Boolean(order.hasShortage),
    order.shortageQuantity || 0,
    order.shortageAmount || 0,
    Boolean(order.deliveryCheck?.pinVerified),
    loc ? [loc[0], loc[1]] : null,
    order.deliveryCheck?.distanceKm ?? null,
    signature ? sha256(signature) : null,
    photo ? sha256(photo) : null
  ]);
}

export function computeSeal(order, images) {
  return crypto.createHmac('sha256', sealKey()).update(sealPayload(order, images)).digest('hex');
}

export function verifySeal(order, images) {
  if (!order.deliverySeal) return false;
  const expected = Buffer.from(computeSeal(order, images), 'hex');
  const stored = Buffer.from(order.deliverySeal, 'hex');
  return expected.length === stored.length && crypto.timingSafeEqual(expected, stored);
}
