import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  loadLeaflet,
  searchPlaces,
  reverseGeocode,
  getCurrentPosition,
  DEFAULT_CENTER,
  LEAFLET_ERROR_MESSAGE
} from '../../utils/leaflet.js';
import Icon from '../common/Icon.jsx';

const round6 = (n) => Math.round(Number(n) * 1e6) / 1e6;

/**
 * Leaflet + OpenStreetMap location picker.
 *
 * - The parent always receives coordinates immediately: if no value exists it
 *   is populated with a default (Cairo) on mount, then replaced by the browser
 *   GPS position as soon as it arrives (autoLocate). Hidden lat/lng inputs are
 *   rendered so the value is present "from the very first moment".
 * - Leaflet is loaded lazily from the CDN; failures show a fallback message and
 *   never throw, and the GPS/search still update the coordinates.
 * - invalidateSize() runs on mount, on container resize and via the ref
 *   (call it when a modal or tab that contains the map becomes visible).
 *
 * onChange({ lat, lng, source }) where source ∈ default | gps | drag | click | search
 */
const MapPicker = forwardRef(function MapPicker(
  { value, onChange, onAddress, autoLocate = true, label = 'حدد المكان على الخريطة', name = 'location', idPrefix = 'map' },
  ref
) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const onAddressRef = useRef(onAddress);
  const valueRef = useRef(value);
  const reverseAbort = useRef(null);
  const reverseTimer = useRef(null);
  const searchAbort = useRef(null);

  const [mapError, setMapError] = useState('');
  const [mapReady, setMapReady] = useState(false);
  const [geoStatus, setGeoStatus] = useState('idle'); // idle | locating | ok | denied | error
  const [geoMessage, setGeoMessage] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  onChangeRef.current = onChange;
  onAddressRef.current = onAddress;
  valueRef.current = value;

  const scheduleReverse = useCallback((point) => {
    if (!onAddressRef.current) return;
    clearTimeout(reverseTimer.current);
    reverseTimer.current = setTimeout(async () => {
      reverseAbort.current?.abort();
      const controller = new AbortController();
      reverseAbort.current = controller;
      try {
        const address = await reverseGeocode(point, controller.signal);
        if (address) onAddressRef.current?.(address);
      } catch {
        /* reverse geocoding is a convenience only */
      }
    }, 700);
  }, []);

  const emit = useCallback(
    (lat, lng, source) => {
      const point = { lat: round6(lat), lng: round6(lng), source };
      onChangeRef.current?.(point);
      if (source !== 'default') scheduleReverse(point);
      return point;
    },
    [scheduleReverse]
  );

  const moveMarker = useCallback((lat, lng, zoom) => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    marker.setLatLng([lat, lng]);
    if (zoom) map.setView([lat, lng], zoom);
    else map.panTo([lat, lng]);
  }, []);

  const locate = useCallback(async () => {
    setGeoStatus('locating');
    setGeoMessage('بنحدد موقعك…');
    try {
      const pos = await getCurrentPosition();
      setGeoStatus('ok');
      setGeoMessage('تم تحديد موقعك.');
      emit(pos.lat, pos.lng, 'gps');
      moveMarker(pos.lat, pos.lng, 15);
    } catch (error) {
      setGeoStatus(error.code === 1 ? 'denied' : 'error');
      setGeoMessage(error.message);
    }
  }, [emit, moveMarker]);

  // 1) Populate coordinates instantly, then ask the browser for GPS.
  useEffect(() => {
    if (!valueRef.current) {
      emit(DEFAULT_CENTER.lat, DEFAULT_CENTER.lng, 'default');
    }
    if (autoLocate) locate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2) Lazily load Leaflet and build the map.
  useEffect(() => {
    let cancelled = false;
    let resizeObserver = null;

    loadLeaflet()
      .then((L) => {
        if (cancelled || !containerRef.current || mapRef.current) return;
        const start = valueRef.current || DEFAULT_CENTER;
        const map = L.map(containerRef.current, {
          center: [start.lat, start.lng],
          zoom: valueRef.current ? 14 : 11,
          zoomControl: true,
          attributionControl: true,
          tap: true
        });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; مساهمو <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
        }).addTo(map);

        const marker = L.marker([start.lat, start.lng], { draggable: true, autoPan: true, keyboard: true, title: 'اسحب الدبوس لمكانك' }).addTo(map);
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          emit(p.lat, p.lng, 'drag');
        });
        map.on('click', (event) => {
          marker.setLatLng(event.latlng);
          emit(event.latlng.lat, event.latlng.lng, 'click');
        });

        mapRef.current = map;
        markerRef.current = marker;
        setMapReady(true);

        // The container may have been hidden (modal animating). Fix tile layout.
        setTimeout(() => map.invalidateSize(), 60);
        setTimeout(() => map.invalidateSize(), 300);
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => map.invalidateSize());
          resizeObserver.observe(containerRef.current);
        }
      })
      .catch((error) => {
        if (!cancelled) setMapError(error.message || LEAFLET_ERROR_MESSAGE);
      });

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      clearTimeout(reverseTimer.current);
      reverseAbort.current?.abort();
      searchAbort.current?.abort();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 3) Keep the marker in sync when the parent changes the value.
  useEffect(() => {
    if (!mapReady || !value || !markerRef.current) return;
    const current = markerRef.current.getLatLng();
    if (Math.abs(current.lat - value.lat) > 1e-6 || Math.abs(current.lng - value.lng) > 1e-6) {
      moveMarker(value.lat, value.lng, value.source === 'gps' || value.source === 'search' ? 15 : undefined);
    }
  }, [value, mapReady, moveMarker]);

  useImperativeHandle(ref, () => ({
    invalidateSize: () => mapRef.current?.invalidateSize(),
    locate
  }));

  // Debounced place search via Nominatim (max ~1 request/second per policy).
  useEffect(() => {
    const term = query.trim();
    if (term.length < 3) {
      setResults([]);
      setSearchError('');
      return undefined;
    }
    const timer = setTimeout(async () => {
      searchAbort.current?.abort();
      const controller = new AbortController();
      searchAbort.current = controller;
      setSearching(true);
      setSearchError('');
      try {
        const rows = await searchPlaces(term, controller.signal);
        setResults(rows);
        if (rows.length === 0) setSearchError('مفيش نتايج، جرّب اسم منطقة أو شارع تاني.');
      } catch (error) {
        if (error.name !== 'AbortError') setSearchError(error.message || 'البحث مش شغال دلوقتي.');
      } finally {
        setSearching(false);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [query]);

  const pickResult = (row) => {
    setResults([]);
    setQuery(row.label.split('،')[0].split(',')[0]);
    emit(row.lat, row.lng, 'search');
    moveMarker(row.lat, row.lng, 16);
    onAddressRef.current?.(row.label);
  };

  return (
    <div className="map-picker">
      <span className="label">{label}</span>

      <div className="map-search">
        <label htmlFor={`${idPrefix}-search`} className="sr-only">
          دوّر على منطقة أو عنوان
        </label>
        <input
          id={`${idPrefix}-search`}
          className="input"
          type="search"
          placeholder="دوّر على منطقة أو عنوان… (مثلًا: مدينة نصر)"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              if (results[0]) pickResult(results[0]);
            }
          }}
          autoComplete="off"
        />
        {results.length > 0 ? (
          <ul className="map-search__results" role="listbox">
            {results.map((row) => (
              <li key={`${row.lat},${row.lng},${row.label}`}>
                <button type="button" role="option" aria-selected="false" onClick={() => pickResult(row)}>
                  {row.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {searching ? <span className="field-hint">بندوّر…</span> : null}
      {searchError ? <span className="field-hint">{searchError}</span> : null}

      <button type="button" className="btn btn-outline btn-block" onClick={locate} disabled={geoStatus === 'locating'}>
        <Icon name="locate" size={18} /> {geoStatus === 'locating' ? 'بنحدد موقعك…' : 'استخدم موقعي الحالي'}
      </button>

      <div className="map-canvas" data-testid={`${idPrefix}-canvas`}>
        {mapError ? (
          <div className="map-fallback" role="alert">
            <Icon name="map" size={32} />
            <span>{mapError}</span>
          </div>
        ) : (
          <div ref={containerRef} style={{ width: '100%', height: '100%' }} aria-label="خريطة لتحديد الموقع" />
        )}
      </div>

      {/* Hidden inputs: coordinates are always present, even if the map is never touched. */}
      <input type="hidden" name={`${name}Lat`} value={value ? value.lat : ''} data-testid={`${idPrefix}-lat`} readOnly />
      <input type="hidden" name={`${name}Lng`} value={value ? value.lng : ''} data-testid={`${idPrefix}-lng`} readOnly />

      <div className="coords-line">
        <span>
          {geoMessage ? (
            <span className={geoStatus === 'ok' ? 'text-success' : geoStatus === 'locating' ? '' : 'text-warning'}>{geoMessage}</span>
          ) : (
            'اسحب الدبوس أو اضغط على الخريطة لتغيير المكان.'
          )}
        </span>
        {value ? (
          <span className="ltr">
            {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
          </span>
        ) : null}
      </div>
      {value && value.source === 'default' ? (
        <span className="field-hint text-warning">الدبوس حاليًا على القاهرة كبداية — حرّكه لمكانك الحقيقي أو استخدم موقعك الحالي.</span>
      ) : null}
    </div>
  );
});

export default MapPicker;
