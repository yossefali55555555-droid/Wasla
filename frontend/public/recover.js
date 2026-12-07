/* Safety net: if the app has not drawn anything a few seconds after load
 * (usually a stale cached file after a deploy), clear the offline caches and
 * the service worker, then reload once. */
(function () {
  var KEY = 'wasla-recovered-at';
  setTimeout(function () {
    var root = document.getElementById('root');
    if (!root || root.childNodes.length) return;
    try {
      var last = Number(sessionStorage.getItem(KEY) || 0);
      if (Date.now() - last < 60000) return; // already tried just now
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch (e) {
      return;
    }
    var jobs = [];
    if (window.caches && caches.keys) {
      jobs.push(caches.keys().then(function (keys) { return Promise.all(keys.map(function (k) { return caches.delete(k); })); }));
    }
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      jobs.push(navigator.serviceWorker.getRegistrations().then(function (regs) { return Promise.all(regs.map(function (r) { return r.unregister(); })); }));
    }
    Promise.all(jobs).catch(function () {}).then(function () { location.reload(); });
  }, 6000);
})();
