import { useEffect, useRef, useState } from 'react';
import Icon from '../common/Icon.jsx';
import { loadLeaflet } from '../../utils/leaflet.js';
import { formatDateTime, formatDateLong } from '../../utils/format.js';

const n = (v) => Number(v || 0).toLocaleString('ar-EG', { maximumFractionDigits: 1 });
const shortTime = (at) =>
  new Date(at).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });
const minutesAgo = (at) => Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000));

/** Straight-line km between two {lat,lng} points. */
function km(a, b) {
  if (!a || !b) return null;
  const R = 6371;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Where the order is right now, as one picture: the truck between the
 * warehouse and the site, and the stage it reached.
 */
export function journeyState(order) {
  const d = order.dispatch || {};
  const delivered = order.status === 'completed';
  const rejected = order.status === 'rejected';
  const tracking = d.tracking || null;
  const from = order.pickupLocation || null;
  const to = order.deliveryLocation || null;
  const total = order.transport?.distanceKm ?? (from && to ? km(from, to) * 1.3 : null);

  // stage: what happened so far (0 ordered … 3 on the way, 4 delivered).
  // next: the step we're waiting for, shown as "now" in the stages row.
  let stage = 0;
  if (order.status === 'confirmed') stage = d.state === 'picked_up' ? 3 : d.state === 'accepted' ? 2 : 1;
  if (delivered) stage = 4;
  const next = delivered ? 5 : rejected ? -1 : stage === 3 ? 3 : stage + 1;

  let progress = 0;
  let left = null;
  if (delivered) progress = 1;
  else if (stage === 3) {
    if (tracking && from && to) {
      const whole = km(from, to);
      const rest = km(tracking, to);
      progress = whole > 0 ? Math.min(0.95, Math.max(0.05, 1 - rest / whole)) : 0.5;
      left = rest * 1.3;
    } else progress = 0.5;
  }

  const live = order.status === 'confirmed' && ['accepted', 'picked_up'].includes(d.state);
  const caption = rejected
    ? order.cancelledBy === 'contractor'
      ? 'الطلب اتلغى.'
      : 'المورد رفض الطلب.'
    : delivered
      ? `اتسلم في الموقع ${order.deliveredAt ? formatDateTime(order.deliveredAt) : ''}${order.hasShortage ? '، بعجز' : ''}.`
      : stage === 3
        ? left !== null
          ? `السواق في الطريق، فاضل حوالي ${n(left)} كم.`
          : 'السواق حمّل الشحنة وفي الطريق للموقع.'
        : stage === 2
          ? 'السواق قبل التوصيلة ورايح يحمّل من المخزن.'
          : stage === 1
            ? d.state === 'requested' || d.state === 'open'
              ? 'المورد أكّد، ومستني سواق يقبل التوصيلة.'
              : `المورد أكّد الطلب${order.expectedDelivery ? `، والتسليم ${formatDateLong(order.expectedDelivery)}` : ''}.`
            : 'مستني المورد يأكد الطلب.';

  return { stage, next, progress, left, total, delivered, rejected, live, tracking, caption, from, to };
}

/** The route drawing: warehouse → truck → site. */
export function TripStrip({ order, compact = false }) {
  const s = journeyState(order);
  const cls = ['trip', compact ? 'trip--compact' : '', s.delivered ? 'is-delivered' : '', s.rejected ? 'is-rejected' : '', s.stage === 3 ? 'is-moving' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <div className={cls} style={{ '--p': s.progress }} data-testid="trip-strip">
      <div className="trip__ends">
        <span>
          <Icon name="store" size={compact ? 15 : 18} /> {order.pickupName || 'المخزن'}
        </span>
        {s.total ? <span className="trip__km">{n(s.total)} كم</span> : null}
        <span>
          <Icon name="pin" size={compact ? 15 : 18} /> الموقع
        </span>
      </div>
      <div className="trip__track" role="img" aria-label={s.caption}>
        <span className="trip__line" />
        <span className="trip__done" />
        <span className="trip__goal" aria-hidden="true">
          {s.delivered ? <Icon name="check" size={compact ? 14 : 18} /> : null}
        </span>
        <span className="trip__truck" aria-hidden="true">
          <Icon name={s.rejected ? 'x' : 'truck'} size={compact ? 18 : 24} />
        </span>
      </div>
      <p className="trip__caption">{s.caption}</p>
    </div>
  );
}

const STAGES = [
  { label: 'اتعمل الطلب', at: (o) => o.createdAt },
  { label: 'المورد أكّد', at: (o) => o.confirmedAt },
  { label: 'سواق قبل', at: (o) => o.dispatch?.acceptedAt },
  { label: 'في الطريق', at: (o) => o.dispatch?.pickedUpAt },
  { label: 'اتسلم', at: (o) => o.deliveredAt }
];

/**
 * One card for the whole journey of an order: the route drawing, the stages
 * with their times, and the driver's live position while he has the job.
 * Re-fetches the order every 30 s while it's moving (onRefresh).
 */
export default function OrderJourney({ order, onRefresh }) {
  const s = journeyState(order);
  // The driver's position on the map shows right away; it can be hidden.
  const [showMap, setShowMap] = useState(true);

  useEffect(() => {
    if (!s.live || !onRefresh) return undefined;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') onRefresh();
    }, 30000);
    return () => clearInterval(t);
  }, [s.live, onRefresh]);

  return (
    <section className="card journey-card" data-testid="order-journey">
      <div className="row-between wrap gap-2">
        <h2 className="mb-0">رحلة الطلب</h2>
        {s.live ? (
          <span className="journey-card__live">
            <i aria-hidden="true" /> متابعة مباشرة
          </span>
        ) : null}
      </div>

      <TripStrip order={order} />

      <ol className={`stages${s.rejected ? ' is-rejected' : ''}`}>
        {STAGES.map((st, i) => {
          const state = s.rejected ? (i === 0 ? 'done' : i === 1 ? 'rejected' : 'todo') : i < s.next ? 'done' : i === s.next ? 'now' : 'todo';
          const at = s.rejected && i === 1 ? order.rejectedAt : st.at(order);
          return (
            <li key={st.label} className={`stage is-${state}`}>
              <span className="stage__dot" aria-hidden="true">
                {state === 'done' ? <Icon name="check" size={13} /> : state === 'rejected' ? <Icon name="x" size={13} /> : null}
              </span>
              <span className="stage__label">{s.rejected && i === 1 ? (order.cancelledBy === 'contractor' ? 'اتلغى' : 'اترفض') : st.label}</span>
              {at && state !== 'todo' ? <span className="stage__time">{shortTime(at)}</span> : null}
            </li>
          );
        })}
      </ol>

      {s.rejected && order.rejectionReason ? <p className="small muted mb-0">السبب: {order.rejectionReason}</p> : null}

      {s.live ? (
        s.tracking ? (
          <div className="journey-card__track">
            <p className="xsmall muted mb-0">
              آخر مكان للسواق من {minutesAgo(s.tracking.at) === 0 ? 'أقل من دقيقة' : `${minutesAgo(s.tracking.at).toLocaleString('ar-EG')} دقيقة`}.
            </p>
            <div className="btn-group">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowMap((v) => !v)} aria-expanded={showMap}>
                <Icon name="pin" size={16} /> {showMap ? 'اخفي الخريطة' : 'شوفه على الخريطة'}
              </button>
              <a className="btn btn-ghost btn-sm" href={`https://www.google.com/maps?q=${s.tracking.lat},${s.tracking.lng}`} target="_blank" rel="noopener noreferrer">
                جوجل ماب
              </a>
            </div>
            {showMap ? <LiveMap tracking={s.tracking} from={s.from} to={s.to} /> : null}
          </div>
        ) : (
          <p className="xsmall muted mb-0">مكان السواق هيظهر أول ما يفتح التوصيلة من موبايله.</p>
        )
      ) : null}
    </section>
  );
}

function LiveMap({ tracking, from, to }) {
  const box = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !box.current) return;
        const at = [tracking.lat, tracking.lng];
        if (!map.current) {
          map.current = L.map(box.current, { zoomControl: true }).setView(at, 13);
          L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current);
          marker.current = L.marker(at).addTo(map.current).bindTooltip('السواق');
          const pts = [at];
          if (from) {
            L.circleMarker([from.lat, from.lng], { radius: 7, color: '#0a72bd' }).addTo(map.current).bindTooltip('المخزن');
            pts.push([from.lat, from.lng]);
          }
          if (to) {
            L.circleMarker([to.lat, to.lng], { radius: 8, color: '#1e8e5a' }).addTo(map.current).bindTooltip('الموقع');
            pts.push([to.lat, to.lng]);
          }
          if (pts.length > 1) map.current.fitBounds(pts, { padding: [24, 24] });
        } else {
          marker.current.setLatLng(at);
        }
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [tracking, from, to]);

  useEffect(
    () => () => {
      map.current?.remove();
      map.current = null;
    },
    []
  );

  if (failed) return <p className="xsmall muted">الخريطة مش راضية تفتح دلوقتي.</p>;
  return <div ref={box} className="track__map" role="img" aria-label="مكان السواق على الخريطة" />;
}
