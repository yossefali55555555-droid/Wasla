// Phone-app (PWA) support: captures the browser's install prompt as early as
// possible (before React mounts, or the event would be missed) and registers
// the service worker in production.

const state = {
  deferredPrompt: null,
  installed: false
};
const listeners = new Set();

function notify() {
  listeners.forEach((fn) => fn(getInstallState()));
}

export function isStandalone() {
  return (
    (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    (typeof navigator !== 'undefined' && navigator.standalone === true)
  );
}

export function isIOS() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isAndroid() {
  return typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '');
}

export function getInstallState() {
  return {
    canPrompt: Boolean(state.deferredPrompt),
    installed: state.installed || isStandalone(),
    ios: isIOS(),
    android: isAndroid()
  };
}

export function subscribeInstall(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Shows the native install dialog. Returns 'accepted' | 'dismissed' | 'unavailable'. */
export async function promptInstall() {
  const prompt = state.deferredPrompt;
  if (!prompt) return 'unavailable';
  state.deferredPrompt = null;
  prompt.prompt();
  const choice = await prompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
  notify();
  return choice.outcome;
}

export function setupPwa() {
  if (typeof window === 'undefined') return;

  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep the event so our own "install the app" button can trigger it.
    event.preventDefault();
    state.deferredPrompt = event;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    state.installed = true;
    state.deferredPrompt = null;
    notify();
  });

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch((error) => {
        console.warn('[pwa] service worker registration failed', error);
      });
    });
  }
}
