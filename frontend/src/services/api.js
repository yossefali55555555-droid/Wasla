/* global __API_URL__ */
// Central HTTP client. All requests go to a relative API base ("/api" by
// default) so the app works on one domain with no hardcoded backend URL.

const RAW_BASE = (typeof __API_URL__ !== 'undefined' && __API_URL__) || import.meta.env.VITE_API_URL || '/api';
export const API_BASE = RAW_BASE.replace(/\/+$/, '');

let csrfToken = null;
let csrfPromise = null;

export class ApiError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.fields = details?.fields || {};
  }
}

export function setCsrfToken(token) {
  csrfToken = token || null;
}

export function apiUrl(path) {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Public product photo. */
export function catalogImageUrl(id) {
  if (!id) return '';
  // A product photo can also be an https link set by the admin.
  if (/^https:\/\//.test(id)) return id;
  return apiUrl(`/public/images/${encodeURIComponent(id)}`);
}

export function uploadUrl(id) {
  return id ? apiUrl(`/uploads/${encodeURIComponent(id)}`) : '';
}

async function fetchCsrfToken() {
  if (!csrfPromise) {
    csrfPromise = fetch(apiUrl('/auth/csrf'), {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    })
      .then(async (response) => {
        if (!response.ok) throw new ApiError(response.status, 'تعذر تجهيز الجلسة، حدّث الصفحة.', 'CSRF_FETCH_FAILED');
        const data = await response.json();
        csrfToken = data.csrfToken;
        return csrfToken;
      })
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
}

async function parseResponse(response) {
  const type = response.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    return response.json();
  }
  const text = await response.text();
  return text ? { message: text } : {};
}

const NETWORK_ERROR_MESSAGE = 'مفيش اتصال بالإنترنت أو السيرفر مش بيرد. اتأكد من النت وجرّب تاني.';

/**
 * request(path, { method, body, query, formData })
 * - JSON bodies are encoded automatically.
 * - FormData bodies are sent as multipart (the browser sets the boundary).
 * - Every non-GET request carries the CSRF token; on a stale token it refreshes
 *   the token once and retries.
 */
export async function request(path, { method = 'GET', body, query, formData, signal, retry = true } = {}) {
  const upperMethod = method.toUpperCase();
  let url = apiUrl(path);
  if (query) {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') params.append(key, String(value));
    });
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const headers = { Accept: 'application/json' };
  const init = { method: upperMethod, credentials: 'same-origin', headers, signal };

  if (formData) {
    init.body = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json; charset=utf-8';
    init.body = JSON.stringify(body);
  }

  if (upperMethod !== 'GET' && upperMethod !== 'HEAD') {
    if (!csrfToken) await fetchCsrfToken();
    headers['X-CSRF-Token'] = csrfToken;
  }

  let response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (error && error.name === 'AbortError') throw error;
    throw new ApiError(0, NETWORK_ERROR_MESSAGE, 'NETWORK_ERROR');
  }

  const data = await parseResponse(response).catch(() => ({}));

  if (!response.ok) {
    const err = data && data.error ? data.error : {};
    if (response.status === 403 && (err.code === 'CSRF_INVALID') && retry) {
      csrfToken = null;
      await fetchCsrfToken();
      return request(path, { method, body, query, formData, signal, retry: false });
    }
    throw new ApiError(
      response.status,
      err.message || (response.status >= 500 ? 'حصلت مشكلة عندنا، جرّب تاني بعد شوية.' : 'الطلب ما نجحش.'),
      err.code || 'HTTP_ERROR',
      err.details
    );
  }

  if (data && typeof data.csrfToken === 'string') {
    csrfToken = data.csrfToken;
  }
  return data;
}

export const api = {
  get: (path, query, options = {}) => request(path, { ...options, method: 'GET', query }),
  post: (path, body, options = {}) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options = {}) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options = {}) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options = {}) => request(path, { ...options, method: 'DELETE' }),
  upload: (path, formData, options = {}) => request(path, { ...options, method: 'POST', formData })
};

export { fetchCsrfToken };
