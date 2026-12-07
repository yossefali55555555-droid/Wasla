// A tab left open across a deploy keeps running the old code. Check now and
// then whether a newer version is live, and if so reload on the next page
// change, so nobody is interrupted mid-form.

const entryOf = (html) => {
  const m = /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(html) || /<script[^>]+src="([^"]+\/assets\/[^"]+\.js)"/.exec(html);
  return m ? m[1] : null;
};

export function installAutoUpdate({ intervalMs = 5 * 60 * 1000 } = {}) {
  if (typeof window === 'undefined' || !window.fetch) return;
  const current = [...document.querySelectorAll('script[type="module"][src]')].map((s) => new URL(s.src, window.location.href).pathname).find((p) => p.includes('/assets/'));
  if (!current) return; // dev server or unexpected markup: nothing to compare
  let stale = false;

  const check = async () => {
    if (stale || document.visibilityState === 'hidden') return;
    try {
      const res = await fetch(`/?v=${Date.now()}`, { cache: 'no-store', headers: { Accept: 'text/html' } });
      if (!res.ok) return;
      const live = entryOf(await res.text());
      if (live && new URL(live, window.location.href).pathname !== current) stale = true;
    } catch {
      /* offline: try again later */
    }
  };

  const reloadIfStale = () => {
    if (stale) window.location.reload();
  };
  // Reload when the app moves to another page (pushState/back/forward).
  const push = window.history.pushState;
  window.history.pushState = function pushState(...args) {
    if (stale) {
      const url = args[2];
      window.location.assign(url ? new URL(url, window.location.href).href : window.location.href);
      return undefined;
    }
    return push.apply(this, args);
  };
  window.addEventListener('popstate', reloadIfStale);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  setInterval(check, intervalMs);
}
