import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { buildPriceAnalysis } from '../src/services/priceAnalysis.js';
import { lineTotal, roundMoney } from '../src/utils/money.js';
import { haversineKm } from '../src/utils/geo.js';
import { processSignature, processDeliveryPhoto, detectImageType } from '../src/services/imageService.js';

const offer = (id, item, supplier, price, distanceKm, classType = 'A') => ({
  id,
  masterItemId: item,
  itemName: `منتج ${item}`,
  unit: 'طن',
  categoryName: 'حديد وتسليح',
  categoryIcon: '🏗️',
  classType,
  price,
  distanceKm,
  supplier: { id: supplier, name: `مورد ${supplier}`, company: '' }
});

test('lineTotal multiplies in piastres without float drift', () => {
  assert.equal(lineTotal(0.1, 3), 0.3);
  assert.equal(lineTotal(1250.5, 7.5), 9378.75);
  assert.equal(lineTotal(45000, 2.375), 106875);
  assert.equal(lineTotal(19.99, 0), 0);
  assert.equal(roundMoney(1.005), 1.01);
});

test('haversine distance Cairo → Giza is a few km', () => {
  const km = haversineKm({ lat: 30.0444, lng: 31.2357 }, { lat: 30.0131, lng: 31.2089 });
  assert.ok(km > 3 && km < 6, `got ${km}`);
});

test('price analysis: cheapest / priciest / average / nearest / best value', () => {
  const result = buildPriceAnalysis(
    [offer('o1', 'i1', 's1', 100, 5), offer('o2', 'i1', 's2', 80, 12), offer('o3', 'i1', 's3', 120, 2), offer('o4', 'i2', 's1', 50, 5)],
    { locationActive: true }
  );
  const item = result.items.find((row) => row.masterItemId === 'i1');
  assert.equal(item.comparable, true);
  assert.equal(item.cheapest.offerId, 'o2');
  assert.equal(item.priciest.offerId, 'o3');
  assert.equal(item.average.price, 100);
  assert.deepEqual(result.badges.o2, ['cheapest']);
  assert.deepEqual([...result.badges.o3].sort(), ['bestValue', 'nearest', 'priciest']);
  const single = result.items.find((row) => row.masterItemId === 'i2');
  assert.equal(single.comparable, false);
  assert.ok(single.reason.length > 0);
});

test('price analysis: same supplier twice is not a comparison', () => {
  const result = buildPriceAnalysis([offer('a', 'i1', 's1', 10, 1), offer('b', 'i1', 's1', 20, 1, 'B')]);
  assert.equal(result.items[0].comparable, false);
  assert.equal(result.badges.a, undefined);
  assert.ok(result.summaryMessage.length > 0);
});

test('price analysis: empty list still returns an explanation', () => {
  const result = buildPriceAnalysis([]);
  assert.equal(result.items.length, 0);
  assert.ok(result.summaryMessage.length > 0);
});

test('image validation: magic bytes, MIME mismatch, blank signature, resize', async () => {
  const blank = await sharp({ create: { width: 600, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .png()
    .toBuffer();
  await assert.rejects(processSignature({ buffer: blank, mimetype: 'image/png' }), (e) => e.code === 'EMPTY_SIGNATURE');

  const ink = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><path d="M20 200 C 120 20, 220 280, 320 100" stroke="#000" stroke-width="5" fill="none"/></svg>'
  );
  const signed = await processSignature({ buffer: await sharp(ink).png().toBuffer(), mimetype: 'image/png' });
  assert.equal(signed.contentType, 'image/png');

  const bigJpeg = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#88aa44' } }).jpeg().toBuffer();
  const photo = await processDeliveryPhoto({ buffer: bigJpeg, mimetype: 'image/jpeg' });
  assert.equal(photo.width, 1600);
  assert.ok(photo.size <= 2 * 1024 * 1024);

  await assert.rejects(processDeliveryPhoto({ buffer: bigJpeg, mimetype: 'image/png' }), (e) => e.code === 'IMAGE_MIME_MISMATCH');
  await assert.rejects(
    processDeliveryPhoto({ buffer: Buffer.from('<?php system($_GET[1]); ?>.........'), mimetype: 'image/jpeg' }),
    (e) => e.code === 'INVALID_IMAGE'
  );
  assert.equal(detectImageType(Buffer.from('RIFF0000WEBPVP8 ')), 'image/webp');
});
