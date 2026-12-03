// Lazy Leaflet loader. Leaflet is fetched from the unpkg CDN only when a map is
// actually shown (inside modals/tabs). If the CDN is unreachable the promise
// rejects with an Arabic message and the UI shows a fallback instead of crashing.

const LEAFLET_VERSION = '1.9.4';
const CSS_URL = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`;
const JS_URL = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`;
const CSS_INTEGRITY = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
const JS_INTEGRITY = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
const TIMEOUT_MS = 12000;

let loaderPromise = null;

export const LEAFLET_ERROR_MESSAGE =
  'الخريطة مش قادرة تتحمّل دلوقتي (ممكن النت ضعيف). موقعك اتحدد برضه من الـ GPS، وتقدر تكمل عادي أو تحدّث الصفحة.';

function addCss() {
  if (document.querySelector('link[data-leaflet]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = CSS_URL;
  link.integrity = CSS_INTEGRITY;
  link.crossOrigin = '';
  link.dataset.leaflet = 'true';
  document.head.appendChild(link);
}

export function loadLeaflet() {
  if (typeof window !== 'undefined' && window.L && window.L.map) return Promise.resolve(window.L);
  if (loaderPromise) return loaderPromise;

  loaderPromise = new Promise((resolve, reject) => {
    try {
      addCss();
      const script = document.createElement('script');
      script.src = JS_URL;
      script.integrity = JS_INTEGRITY;
      script.crossOrigin = '';
      script.async = true;
      const timer = setTimeout(() => {
        reject(new Error(LEAFLET_ERROR_MESSAGE));
      }, TIMEOUT_MS);
      script.onload = () => {
        clearTimeout(timer);
        if (window.L && window.L.map) resolve(window.L);
        else reject(new Error(LEAFLET_ERROR_MESSAGE));
      };
      script.onerror = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error(LEAFLET_ERROR_MESSAGE));
      };
      document.head.appendChild(script);
    } catch {
      reject(new Error(LEAFLET_ERROR_MESSAGE));
    }
  }).catch((error) => {
    // Allow a later retry (e.g. when connectivity returns).
    loaderPromise = null;
    throw error;
  });

  return loaderPromise;
}

// Default map center: Cairo.
export const DEFAULT_CENTER = { lat: 30.0444, lng: 31.2357 };

export async function searchPlaces(query, signal) {
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    addressdetails: '0',
    limit: '6',
    countrycodes: 'eg',
    'accept-language': 'ar'
  });
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    signal,
    headers: { Accept: 'application/json' }
  });
  if (!response.ok) throw new Error('البحث مش شغال دلوقتي، حرّك الدبوس على الخريطة بإيدك.');
  const rows = await response.json();
  return rows.map((row) => ({
    label: row.display_name,
    lat: Number(row.lat),
    lng: Number(row.lon)
  }));
}

export async function reverseGeocode({ lat, lng }, signal) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    format: 'jsonv2',
    zoom: '17',
    'accept-language': 'ar'
  });
  const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
    signal,
    headers: { Accept: 'application/json' }
  });
  if (!response.ok) return '';
  const data = await response.json();
  return data.display_name || '';
}

/** Promise wrapper around the browser geolocation API with Arabic errors. */
export function getCurrentPosition({ timeout = 12000 } = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('المتصفح ده مش بيدعم تحديد الموقع. حدد مكانك على الخريطة بإيدك.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (error) => {
        const messages = {
          1: 'رفضت إذن تحديد الموقع. تقدر تحدد مكانك على الخريطة أو تدوّر بالاسم.',
          2: 'مش قادرين نحدد موقعك دلوقتي. حدد مكانك على الخريطة بإيدك.',
          3: 'تحديد الموقع خد وقت طويل. حدد مكانك على الخريطة بإيدك.'
        };
        reject(Object.assign(new Error(messages[error.code] || messages[2]), { code: error.code }));
      },
      { enableHighAccuracy: true, timeout, maximumAge: 60000 }
    );
  });
}
