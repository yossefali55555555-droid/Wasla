// Money helpers. Amounts are Egyptian pounds with 2 decimal places.
// Multiplying through integer piastres avoids floating point drift
// such as 0.1 * 3 = 0.30000000000000004.

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function roundQuantity(value) {
  return Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;
}

/** unitPrice × quantity, computed in piastres and returned in pounds. */
export function lineTotal(unitPrice, quantity) {
  const piastres = Math.round(Number(unitPrice) * 100);
  const milliQuantity = Math.round(Number(quantity) * 1000);
  // piastres × milliQuantity / 1000 → piastres, then back to pounds.
  return Math.round((piastres * milliQuantity) / 1000) / 100;
}

// Arabic thousands (٬) and decimal (٫) marks look alike in most fonts, so
// thousands are grouped with a (no-break) space: «٣٨ ٥٠٠» vs «٣٩٦٫١٣».
const moneyFmt = new Intl.NumberFormat('ar-EG', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const qtyFmt = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 3 });
const clear = (fmt, value) =>
  fmt
    .formatToParts(value)
    .map((p) => (p.type === 'group' ? '\u00A0' : p.value))
    .join('');

export function formatEGP(value) {
  return `${clear(moneyFmt, roundMoney(value))} ج.م`;
}

export function formatQuantity(value) {
  return clear(qtyFmt, roundQuantity(value));
}
