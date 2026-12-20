/* 옐리노트 오프라인 캐시 (루트 도메인 / 기준) */
const CACHE = 'yelli-sequence-builder-v73';
const ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/assets/sheet-seated.jpg',
  '/assets/sheet-standing.jpg',
  '/assets/sheet-core.jpg',
  '/assets/sheet-fold.jpg',
  '/assets/sheet-backbend.jpg',
  '/assets/sheet-hips.jpg',
  '/assets/icons/v3/nav-home.png',
  '/assets/icons/v3/nav-seq.png',
  '/assets/icons/v3/nav-healing.png',
  '/assets/icons/v3/nav-notes.png',
  '/assets/icons/v3/nav-settle.png',
  '/assets/icons/v3/nav-jobs.png',
  '/assets/icons/v3/nav-programs.png',
  '/assets/icons/v3/job-regular.png',
  '/assets/icons/v3/job-daegang.png',
  '/assets/icons/v3/job-public.png',
  '/assets/icons/v3/job-studio.png',
  '/assets/icons/v3/job-yoga.png',
  '/assets/icons/v3/job-pilates.png',
  '/assets/icons/v3/job-barre.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // 페이지(HTML)는 네트워크 우선: 새로 배포한 버전이 바로 보이게 하고,
  // 인터넷이 없을 때만 캐시로 연다.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('/index.html', { ignoreSearch: true }))
    );
    return;
  }

  // 그림·아이콘 등 정적 파일은 캐시 우선
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
