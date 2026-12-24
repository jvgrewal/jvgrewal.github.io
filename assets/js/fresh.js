// Browsers may show a saved copy of a page after a new version is published.
// Check for a newer build when that can happen, and reload once if there is one.
(() => {
  const version = html => Number(/<meta name="site-version" content="(\d+)">/.exec(html)?.[1]);
  const current = Number(document.querySelector('meta[name="site-version"]')?.content);
  if (!current) return;
  const MINUTE = 60000;
  const entry = performance.getEntriesByType('navigation')[0];
  // A page that just came over the network is already current.
  let checked = entry && entry.transferSize > 0 ? performance.now() : -MINUTE;

  async function check() {
    if (document.hidden || performance.now() - checked < MINUTE) return;
    checked = performance.now();
    try {
      const response = await fetch(location.pathname, { cache: 'no-cache' });
      const latest = response.ok ? version(await response.text()) : 0;
      if (!(latest > current) || sessionStorage.getItem('reloaded-for') === String(latest)) return;
      // Remember the attempt so a lagging server can never cause a reload loop.
      sessionStorage.setItem('reloaded-for', latest);
      location.reload();
    } catch { /* Offline or storage blocked: keep the page as it is. */ }
  }

  window.addEventListener('pageshow', event => {
    if (event.persisted) checked = -MINUTE;
    check();
  });
  document.addEventListener('visibilitychange', check);
})();
