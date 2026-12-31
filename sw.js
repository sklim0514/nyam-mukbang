// sw.js — 홈 화면 앱으로 깔았을 때 인터넷 없이도 열리게, 게임 파일을 기기에 저장해 둔다
'use strict';

const CACHE = 'nyam-mukbang-v1';
// 게임은 index.html 과 3D 무대(stage3d.js) 두 파일이다. 시작 주소('./')로 한 번만 저장한다
const FILES = ['./', 'stage3d.js', 'manifest.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
// 3D 를 그리는 three.js (stage3d.js 가 부르는 주소와 같아야 한다)
const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.module.min.js';
const STATIC = /\.(html|json|png|svg|ico|js|css)$/;

self.addEventListener('install', (e) => {
  // three.js 는 못 받아도 설치는 되게 한다 (그때는 게임이 2D 그림으로 나온다)
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES).then(() => c.add(THREE_URL).catch(() => {}))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const keep = (res) => { if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(req, cp)).catch(() => {}); } return res; };
  if (url.origin === self.location.origin) {
    // 게임 파일만 다룬다: 인터넷이 되면 새 것을 받아 바꿔 두고, 안 되면 저장해 둔 것을 쓴다
    if (req.mode !== 'navigate' && !STATIC.test(url.pathname)) return;
    // 주소 뒤에 ?가 붙은 것(설치하러 넘어올 때의 ?install=1 등)은 같은 파일이라 따로 저장하지 않는다
    e.respondWith(fetch(req).then((res) => (url.search ? res : keep(res))).catch(() => caches.match(req, { ignoreSearch: true, ignoreVary: true })
      .then((r) => r || (req.mode === 'navigate' ? caches.match('./') : null)).then((r) => r || Response.error())));
  } else if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    // 글꼴: 저장해 둔 것이 있으면 그것부터
    e.respondWith(caches.match(req, { ignoreVary: true }).then((r) => r || fetch(req).then(keep)));
  } else if (req.url === THREE_URL) {
    // three.js: 버전이 주소에 들어 있어 바뀌지 않는다. 저장해 둔 것이 있으면 그것부터
    e.respondWith(caches.match(req, { ignoreVary: true }).then((r) => r || fetch(req).then(keep)));
  }
  // 그 밖의 주소(로그인·저장 서버)는 건드리지 않는다. 언제나 인터넷으로 바로 간다
});
// 화면이 알려 준 글꼴 주소를 저장해 둔다 (처음 연 날에도 다음부터 인터넷 없이 같은 글꼴이 나오게)
self.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.type !== 'keep' || !Array.isArray(d.urls)) return;
  const urls = d.urls.filter((u) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)).slice(0, 80);
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(urls.map((u) => c.match(u, { ignoreVary: true }).then((hit) => hit || fetch(u).then((res) => (res.ok ? c.put(u, res) : null))).catch(() => {})))));
});
