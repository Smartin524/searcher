"use strict";

// Skin switcher: a small button in the bottom-right corner.
(() => {
  const skins = globalThis.SearcherSkins;
  if (!skins) return;
  const button = document.createElement('button');
  button.id = 'skin-button';
  button.type = 'button';
  button.tabIndex = -1; // Search fields own the normal Tab sequence.
  button.title = '皮肤';
  button.setAttribute('aria-label', '皮肤');
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1" opacity=".55"/><rect x="2" y="9" width="5" height="5" rx="1" opacity=".55"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg>';
  document.body.append(button);
  let panel = null;

  function option(label, daily, note = '') {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'skin-option';
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(skins.daily === daily));
    const text = document.createElement('span');
    text.textContent = label;
    const today = document.createElement('span');
    today.className = 'skin-today';
    today.textContent = note;
    const check = document.createElement('span');
    check.className = 'skin-check';
    check.textContent = '✓';
    item.append(text, today, check);
    item.addEventListener('click', () => { skins.setDaily(daily); render(); });
    return item;
  }
  function render() {
    panel?.replaceChildren(option('默认', false), option('轮换', true, skins.today.name));
  }
  function close() {
    panel?.remove();
    panel = null;
    button.setAttribute('aria-expanded', 'false');
  }
  function open() {
    panel = document.createElement('div');
    panel.className = 'skin-panel';
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', '皮肤');
    render();
    document.body.append(panel);
    button.setAttribute('aria-expanded', 'true');
  }
  button.addEventListener('click', () => (panel ? close() : open()));
  document.addEventListener('pointerdown', event => {
    if (panel && !panel.contains(event.target) && !button.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
  document.addEventListener('searcher-skinchange', render);
})();
