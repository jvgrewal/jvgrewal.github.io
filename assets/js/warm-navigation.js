// Warm the browser's HTTP cache without running the Reading page on Home.
(() => {
  const network = navigator.connection;
  if (network?.saveData || /2g/.test(network?.effectiveType)) return;

  const { style, script, cover, mathStyles = '' } = document.currentScript.dataset;
  const pages = [...document.querySelectorAll('header nav a')].map(link => link.href);
  for (const url of new Set([...pages, style, script, cover, ...mathStyles.split(' ')])) {
    if (!url) continue;
    fetch(url, { priority: 'low', mode: 'same-origin', cache: 'default' })
      .catch(() => {}); // Normal links still work if a speculative request fails.
  }
})();
