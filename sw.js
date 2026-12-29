"use strict";

// Keeps the new tab page on the latest commit of the GitHub repository.
//
// The page's files are served from a local copy of that commit. Every new tab opens
// from the copy at once and checks GitHub in the background, so an update shows in
// the next tab. Without a copy (first run, never online) the installed files are used.
//
// Chrome reads manifest.json and this file from the installed folder only. When the
// repository changes one of them, update-notice.js asks for a manual update.
//
// Development: an empty file named `use-local-files` in the folder (ignored by git)
// turns all of this off, so local edits show up right away.
const REPO = 'Smartin524/searcher';
const BRANCH = 'main';
const API = `https://api.github.com/repos/${REPO}`;
// The second source is for networks where the first is blocked. Hashes are checked for both.
const SOURCES = [
  `https://raw.githubusercontent.com/${REPO}/`,
  `https://cdn.jsdelivr.net/gh/${REPO}@`,
];
const CHECK_INTERVAL = 2 * 60 * 1000; // GitHub allows 60 anonymous requests an hour.
const TYPES = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  woff2: 'font/woff2',
};
const INSTALLED_ONLY = ['manifest.json', 'sw.js'];

// Cache keys have to be http(s) URLs; nothing is ever requested from this address.
const STATE = 'https://searcher.invalid/state';
const CHECKED = 'https://searcher.invalid/checked';
const blobKey = sha => `https://searcher.invalid/blob/${sha}`;
const extension = path => path.split('.').pop();
const openStore = () => caches.open('searcher');

// { files: { path: sha }, previous: { path: sha }, commit, manual }
async function readState(store) {
  return (await store.match(STATE))?.json();
}

async function useLocalFiles() {
  try { return (await fetch(chrome.runtime.getURL('use-local-files'))).ok; } catch { return false; }
}

// ---- Serving ----

const pages = new Map(); // Client id -> its files, so one page never mixes two versions.

async function serve(event, path) {
  try {
    const store = await openStore();
    let files = pages.get(event.clientId);
    if (!files) {
      files = await useLocalFiles() ? {} : (await readState(store))?.files || {};
      const client = event.resultingClientId || event.clientId;
      if (client) pages.set(client, files);
      if (pages.size > 50) pages.delete(pages.keys().next().value);
    }
    if (files[path]) {
      const response = await store.match(blobKey(files[path]));
      if (response) return response;
      await store.delete(STATE); // Incomplete copy: use the installed files until the next check.
    }
  } catch {}
  return fetch(event.request);
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin || event.request.method !== 'GET') return;
  const path = decodeURIComponent(url.pathname.slice(1));
  if (!TYPES[extension(path)] || path.startsWith('_') || INSTALLED_ONLY.includes(path)) return;
  event.respondWith(serve(event, path));
  if (event.request.mode === 'navigate') event.waitUntil(update());
});

// ---- Updating ----

async function request(url, accept) {
  const response = await fetch(url, {
    headers: accept ? { Accept: accept } : {},
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

// Git's own file hash, as listed in the repository tree.
async function gitHash(bytes) {
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
  const data = new Uint8Array(header.length + bytes.byteLength);
  data.set(header);
  data.set(new Uint8Array(bytes), header.length);
  const hash = await crypto.subtle.digest('SHA-1', data);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function download(store, commit, path, sha) {
  if (await store.match(blobKey(sha))) return;
  let failure;
  for (const source of SOURCES) {
    try {
      const response = await request(`${source}${commit}/${path.split('/').map(encodeURIComponent).join('/')}`);
      const bytes = await response.arrayBuffer();
      if (await gitHash(bytes) !== sha) throw new Error(`Hash mismatch: ${path}`);
      await store.put(blobKey(sha), new Response(bytes, { headers: { 'Content-Type': TYPES[extension(path)] } }));
      return;
    } catch (error) { failure = error; }
  }
  throw failure;
}

// Whether the repository's copy of an installed-only file differs from the installed one.
async function differs(store, files, path) {
  if (!files[path]) return true;
  const latest = await (await store.match(blobKey(files[path]))).text();
  const installed = await (await fetch(chrome.runtime.getURL(path))).text();
  const normalize = path === 'manifest.json'
    ? text => JSON.stringify({ ...JSON.parse(text), version: '' })
    : text => text.replace(/\r\n/g, '\n'); // Git on Windows may convert line endings.
  return normalize(latest) !== normalize(installed);
}

async function fetchLatest() {
  if (await useLocalFiles()) return;
  const store = await openStore();
  const commit = (await (await request(`${API}/commits/${BRANCH}`, 'application/vnd.github.sha')).text()).trim();
  const state = await readState(store);
  if (state?.commit === commit && !state.manual) return;

  let files = state?.latest;
  if (state?.commit !== commit) {
    const { tree } = await (await request(`${API}/git/trees/${commit}?recursive=1`)).json();
    files = Object.fromEntries(tree
      .filter(item => item.type === 'blob' && TYPES[extension(item.path)])
      .map(item => [item.path, item.sha]));
  }
  // Everything is downloaded before the state changes, so a dropped connection keeps the old version.
  const results = await Promise.allSettled(Object.entries(files).map(([path, sha]) => download(store, commit, path, sha)));
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;

  // A new manifest can mean new permissions, which the new page may need: keep the current page until then.
  const newManifest = await differs(store, files, 'manifest.json');
  const manual = newManifest || await differs(store, files, 'sw.js');
  const next = { commit, manual, latest: files, files: newManifest ? state?.files : files, previous: state?.files };
  await store.put(STATE, new Response(JSON.stringify(next)));

  // Pages still open on the previous version may load more of its files.
  const keep = new Set([next.latest, next.files, next.previous].flatMap(list => Object.values(list || {})).map(blobKey));
  for (const { url } of await store.keys()) {
    if (url.startsWith(blobKey('')) && !keep.has(url)) await store.delete(url);
  }
}

let running = null;
function update({ force = false } = {}) {
  running ??= (async () => {
    // Stored, because Chrome stops this worker after about 30 idle seconds.
    const store = await openStore();
    const checked = Number(await (await store.match(CHECKED))?.text()) || 0;
    if (!force && Math.abs(Date.now() - checked) < CHECK_INTERVAL) return;
    await store.put(CHECKED, new Response(String(Date.now())));
    await fetchLatest();
  })()
    .catch(error => console.info('Searcher update skipped:', error.message))
    .finally(() => { running = null; });
  return running;
}

chrome.runtime.onInstalled.addListener(() => update({ force: true }));
chrome.runtime.onStartup.addListener(() => update());
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message !== 'needs-manual-update') return;
  (async () => !await useLocalFiles() && !!(await readState(await openStore()))?.manual)().then(reply, () => reply(false));
  return true;
});
