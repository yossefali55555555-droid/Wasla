import { useEffect, useRef, useState } from 'react';
import { loadLeaflet } from '../../utils/leaflet.js';
import Icon from '../common/Icon.jsx';
import { formatDateTime } from '../../utils/format.js';

const STEPS = [
  { key: 'confirmed', label: 'المورد أكّد الطلب' },
  { key: 'accepted', label: 'سواق قبل التوصيلة' },
  { key: 'picked_up', label: 'السواق حمّل الشحنة وفي الطريق' },
  { key: 'delivered', label: 'الشحنة اتسلمت' }
];

function stepIndex(order) {
  if (order.status === 'completed') return 3;
  const s = order.dispatch?.state;
  if (s === 'picked_up') return 2;
  if (s === 'accepted') return 1;
  return 0;
}

const minutesAgo = (at) => Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000));

/**
 * Order stages with the driver, and the driver's live position on a map while
 * he has the job. The parent re-fetches the order every 30 s (onRefresh).
 */
export default function TrackShipment({ order, onRefresh }) {
  const step = stepIndex(order);
  const d = order.dispatch || {};
  const tracking = d.tracking;
  const live = order.status === 'confirmed' && ['accepted', 'picked_up'].includes(d.state);
  const mapBox = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const [mapError, setMapError] = useState(false);

  // Poll while the shipment is moving.
  useEffect(() => {
    if (!live || !onRefresh) return undefined;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') onRefresh();
    }, 30000);
    return () => clearInterval(t);
  }, [live, onRefresh]);

  useEffect(() => {
    if (!tracking || !mapBox.current) return;
    let cancelled = false;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !mapBox.current) return;
        const at = [tracking.lat, tracking.lng];
        if (!map.current) {
          map.current = L.map(mapBox.current, { zoomControl: true, attributionControl: true }).setView(at, 14);
          L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current);
          marker.current = L.marker(at).addTo(map.current);
          const site = order.deliveryLocation;
          if (site) L.circleMarker([site.lat, site.lng], { radius: 8, color: '#1e8e5a' }).addTo(map.current).bindTooltip('موقعك');
        } else {
          marker.current.setLatLng(at);
          map.current.panTo(at);
        }
      })
      .catch(() => setMapError(true));
    return () => {
      cancelled = true;
    };
  }, [tracking, order.deliveryLocation]);

  useEffect(
    () => () => {
      map.current?.remove();
      map.current = null;
    },
    []
  );

  return (
    <div className="track" data-testid="track-shipment">
      <ol className="track__steps">
        {STEPS.map((s, i) => (
          <li key={s.key} className={i < step ? 'is-done' : i === step ? 'is-now' : ''}>
            <span className="track__dot" aria-hidden="true">{i < step ? <Icon name="check" size={12} /> : null}</span>
            <span>
              {s.label}
              {s.key === 'accepted' && d.acceptedAt && i <= step ? <span className="xsmall muted"> · {formatDateTime(d.acceptedAt)}</span> : null}
              {s.key === 'picked_up' && d.pickedUpAt && i <= step ? <span className="xsmall muted"> · {formatDateTime(d.pickedUpAt)}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      {live ? (
        tracking ? (
          <div className="track__map-wrap">
            {mapError ? null : <div ref={mapBox} className="track__map" role="img" aria-label="مكان السواق على الخريطة" />}
            <p className="xsmall muted mb-0">
              آخر مكان للسواق من {minutesAgo(tracking.at) === 0 ? 'أقل من دقيقة' : `${minutesAgo(tracking.at).toLocaleString('ar-EG')} دقيقة`}.{' '}
              <a href={`https://www.google.com/maps?q=${tracking.lat},${tracking.lng}`} target="_blank" rel="noopener noreferrer">
                افتحه في الخريطة
              </a>
            </p>
          </div>
        ) : (
          <p className="xsmall muted mb-0">مكان السواق هيظهر هنا أول ما يفتح التوصيلة من موبايله.</p>
        )
      ) : null}
    </div>
  );
}
