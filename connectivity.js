"use strict";

(() => {
  const warning = document.querySelector('#connection-warning');
  let timer;
  let pending;
  let failures = 0;

  function show(message) {
    warning.hidden = !message;
    warning.setAttribute('aria-label', message + '，点击重新检测');
  }

  async function check() {
    clearTimeout(timer);
    pending?.abort();
    if (document.hidden) return;
    if (!navigator.onLine) {
      failures = 0;
      show('网络已断开');
      return;
    }
    if (!failures) show('');
    const controller = new AbortController();
    pending = controller;
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      // Alternate endpoints so a blocked connectivity probe alone cannot light the indicator.
      const url = failures % 2 === 0
        ? 'https://www.google.com/favicon.ico'
        : 'https://www.google.com/generate_204';
      await fetch(url, {
        mode: 'no-cors',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      if (pending !== controller) return;
      failures = 0;
      show('');
    } catch {
      if (pending !== controller || document.hidden || !navigator.onLine) return;
      failures++;
      if (failures >= 2) show('Google 无法连接 · 检查 VPN');
    } finally {
      clearTimeout(timeout);
    }
    timer = setTimeout(check, failures === 1 ? 800 : failures ? 15000 : 60000);
  }

  warning.addEventListener('click', check);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('online', check);
  window.addEventListener('offline', check);
  check();
})();
