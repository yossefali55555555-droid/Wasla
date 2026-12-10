// WhatsApp messages Wasla writes: plain text that WhatsApp itself formats
// (*bold*, _italic_, ```mono```), so it reads like a tidy order slip, free.
import { formatQty } from './format.js';

const money = (n) => `${Math.round(n).toLocaleString('ar-EG')} ج`;
const num = (i) => (i + 1).toLocaleString('ar-EG');

/** The order a contractor sends to Wasla's number. */
export function orderMessage({ intro, lines = [], location = '', address = '', note = '', code = '', tail = '' }) {
  const items = lines.filter((l) => l.name);
  const out = [intro, ''];
  if (items.length) {
    out.push('*الطلب:*');
    items.forEach((l, i) => {
      const qty = l.quantity > 0 ? `${formatQty(l.quantity)} ${l.unit || ''}`.trim() : `...... ${l.unit || ''} _(اكتب الكمية)_`.replace('  ', ' ');
      out.push(`${num(i)}. *${l.name}*: ${qty}`);
      if (l.priceRange?.min) {
        const { min, max } = l.priceRange;
        out.push(`   _السعر على وصلة ${max && max !== min ? `من ${money(min)} لـ ${money(max)}` : money(min)} لل${l.unit || 'وحدة'}_`);
      }
    });
    out.push('');
  }
  if (location) out.push(`📍 *الموقع:* ${location}`);
  if (address) out.push(`🏠 *العنوان:* ${address}`);
  if (note) out.push(`📝 *ملاحظة:* ${note}`);
  if (location || address || note) out.push('');
  if (tail) out.push(tail, '');
  if (code) {
    out.push(`كود الطلب: \`\`\`${code}\`\`\``);
    out.push('_ابعت الرسالة زي ما هي، وفريق وصلة هيرد عليك بأحسن الأسعار._');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** What the team sends the contractor once the orders are in his account. */
export function placedMessage({ contractor, orders, origin, setPasswordUrl = '' }) {
  const total = orders.reduce((s, o) => s + (o.originalTotal || 0), 0);
  const out = [`أهلاً ${contractor.name} 👋`, 'طلبك اتسجل على *وصلة*:', ''];
  orders.forEach((o, i) => {
    out.push(`${num(i)}. *${o.itemName}*`);
    out.push(`   من ${o.supplier.company || o.supplier.name}، حوالي ${money(o.originalTotal)}`);
    out.push(`   ${origin}/orders/${o.id}`);
  });
  if (orders.length > 1) out.push('', `*الإجمالي التقريبي:* ${money(total)}`);
  out.push(
    '',
    '⏳ هنبلغك أول ما المورد يأكد ويحدد ميعاد التسليم.',
    '✅ يوم التسليم: *اعدّ الكميات قبل ما توقّع* في الطلب. الفاتورة بتتعمل على اللي استلمته بس.'
  );
  if (setPasswordUrl) out.push('', '🔑 اختار الباسورد بتاعك من اللينك ده (صالح ٢٤ ساعة):', setPasswordUrl);
  return out.join('\n');
}

/** Short replies the team sends while handling a request. */
export const QUICK_REPLIES = [
  { id: 'got', label: 'استلمنا الطلب', text: (n) => `أهلاً ${n} 👋\nاستلمنا طلبك على *وصلة* وبنجهزلك أحسن الأسعار من الموردين. دقايق ونرجعلك.` },
  { id: 'qty', label: 'محتاجين الكميات', text: (n) => `أهلاً ${n}،\nعشان نجيبلك السعر الصح، ابعتلنا *الكمية* لكل بند من فضلك.` },
  { id: 'loc', label: 'محتاجين اللوكيشن', text: (n) => `أهلاً ${n}،\nابعتلنا *لوكيشن الموقع* من واتساب (📎 ← الموقع) عشان نختارلك أقرب مورد ونحسب النقل.` },
  { id: 'wait', label: 'بنكلم الموردين', text: (n) => `${n}، بنأكد التوفر مع الموردين دلوقتي، وهنبعتلك التفاصيل في أقرب وقت 🙏` }
];

/** Pulls a Wasla order code out of anything pasted (the whole message, a link…). */
export function extractCode(text) {
  const m = String(text || '').toUpperCase().match(/WS-[A-Z0-9]{4,8}/);
  return m ? m[0] : String(text || '').trim();
}
