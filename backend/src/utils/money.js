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

// Standard Arabic marks: inside right-to-left text they keep the digits in
// order (a space between digit groups would reverse them).
const moneyFmt = new Intl.NumberFormat('ar-EG', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const qtyFmt = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 3 });
const clear = (fmt, value) => fmt.format(value);

export function formatEGP(value) {
  return `${clear(moneyFmt, roundMoney(value))} ج.م`;
}

export function formatQuantity(value) {
  return clear(qtyFmt, roundQuantity(value));
}
