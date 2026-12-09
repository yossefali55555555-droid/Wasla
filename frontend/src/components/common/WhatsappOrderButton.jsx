import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { Spinner } from './Feedback.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { whatsappService, waLink, mapsLink } from '../../services/whatsapp.js';
import { formatQty } from '../../utils/format.js';

const INTRO = 'السلام عليكم، عايز أطلب من وصلة:';

/**
 * "Order on WhatsApp": saves what the person was about to order as a draft,
 * then opens a chat with Wasla's number with the order written out and its code.
 * lines: [{ name, quantity, unit, offerId?, masterItemId? }]
 * Hidden when no WhatsApp number is set in the admin settings.
 */
export default function WhatsappOrderButton({ source = 'other', lines = [], location = null, address = '', note = '', label = 'اطلب على واتساب', className = 'btn btn-success', intro = INTRO }) {
  const toast = useToast();
  const [number, setNumber] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    whatsappService
      .number()
      .then((n) => alive && setNumber(n))
      .catch(() => alive && setNumber(''));
    return () => {
      alive = false;
    };
  }, []);

  if (!number) return null;

  const open = async () => {
    // Open the tab now: browsers block windows opened after an await.
    const tab = window.open('about:blank', '_blank');
    setBusy(true);
    let code = '';
    try {
      if (lines.length || location) {
        code = await whatsappService.createDraft({
          source,
          lines: lines
            .filter((l) => l.name)
            .slice(0, 60)
            .map((l) => ({
              name: String(l.name).slice(0, 200),
              quantity: l.quantity > 0 ? l.quantity : 0,
              unit: l.unit || '',
              ...(l.offerId ? { offerId: l.offerId } : {}),
              ...(l.masterItemId ? { masterItemId: l.masterItemId } : {})
            })),
          ...(location ? { location: { lat: location.lat, lng: location.lng } } : {}),
          address: (address || '').slice(0, 300),
          note: (note || '').slice(0, 500)
        });
      }
    } catch {
      // The chat still opens without a code; the team reads the message itself.
    } finally {
      setBusy(false);
    }
    const body = [
      intro,
      // A line without a quantity (ordered from the prices page) asks for one.
      ...lines.filter((l) => l.name).map((l) => (l.quantity > 0 ? `- ${l.name}: ${formatQty(l.quantity)} ${l.unit || ''}`.trim() : `- ${l.name}، الكمية: ... ${l.unit || ''}`.trim())),
      location ? `موقع المشروع: ${mapsLink(location)}` : '',
      address ? `العنوان: ${address}` : '',
      code ? `كود الطلب: ${code}` : ''
    ]
      .filter(Boolean)
      .join('\n');
    const url = waLink(number, body);
    if (tab && !tab.closed) tab.location.href = url;
    else window.location.href = url;
    if (!code && lines.length) toast.info('فتحنا واتساب. ابعت الرسالة وهنكمل معاك هناك.');
  };

  return (
    <button type="button" className={className} onClick={open} disabled={busy} data-testid="whatsapp-order">
      {busy ? <Spinner small /> : <Icon name="chat" size={18} />} {label}
    </button>
  );
}
