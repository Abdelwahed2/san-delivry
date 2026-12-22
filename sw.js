/* ============================================================
   Service Worker — دليفري صان الحجر
   ------------------------------------------------------------
   1) بيخلي الموقع يتسطّب على الشاشة الرئيسية.
   2) بيخلي الصفحة تفتح بسرعة، ولو النت قطع بيفتح آخر نسخة.
   3) بيحفظ منيوهات الأماكن، فأول ما تفتح مكان تاني مرة بيكون جاهز.

   المنيوهات (products.json) من النت الأول دايمًا: أول ما مكان
   يغيّر سعره وينشر، بيتحدّث هنا على طول، والكاش بديل بس لما
   النت يقطع.

   ⚠️ لو غيّرت أي ملف من ملفات الموقع، غيّر رقم VERSION تحت.
   ============================================================ */

var VERSION = 'v3';
var SHELL_CACHE = 'sandev-shell-' + VERSION;
var DATA_CACHE = 'sandev-data-' + VERSION;
var IMG_CACHE = 'sandev-img-' + VERSION;

var SHELL = [
  './',
  'index.html',
  'manifest.json',
  'css/style.css',
  'css/fonts.css',
  'assets/fonts/cairo-arabic.woff2',
  'assets/fonts/cairo-latin.woff2',
  'js/config.js',
  'js/data.js',
  'js/menus.js',
  'js/demo-data.js',
  'js/app.js',
  'js/install.js',
  'assets/logo.svg',
  'assets/favicon.png',
  'assets/apple-touch-icon.png',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable-192.png',
  'assets/icon-maskable-512.png'
];

var MENU_FILE = /\/products\.json(\?.*)?$/i;
var PLACES_FILE = /\/places\.json(\?.*)?$/i;

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return null; });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== SHELL_CACHE && key !== DATA_CACHE && key !== IMG_CACHE) return caches.delete(key);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* ---------- warming صور المنتجات بعد ما الصفحة تفتح ---------- */
self.addEventListener('message', function (event) {
  var data = event.data || {};
  if (data.type === 'warm' && Array.isArray(data.urls) && data.urls.length) {
    event.waitUntil(warmImages(data.urls));
  }
});

function warmImages(urls) {
  return caches.open(IMG_CACHE).then(function (cache) {
    return cache.keys().then(function (keys) {
      var have = {};
      keys.forEach(function (k) { have[k.url] = true; });
      var todo = urls.filter(function (u) { return u && !have[u]; }).slice(0, 40);
      var i = 0;
      function next() {
        if (i >= todo.length) return Promise.resolve();
        var u = todo[i++];
        return fetch(u, { mode: 'cors' }).then(function (res) {
          if (res && res.ok) return cache.put(u, res.clone());
          return null;
        }).catch(function () { return null; }).then(next);
      }
      return next();
    });
  });
}

/* ---------- الشبكة ---------- */
self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = req.url;
  if (!/^https?:/i.test(url)) return;

  /* ملف الأماكن: من النت الأول */
  if (PLACES_FILE.test(url)) {
    event.respondWith(networkFirst(req, DATA_CACHE));
    return;
  }
  /* منيوهات الأماكن (من أي سيرفر): من النت الأول */
  if (MENU_FILE.test(url)) {
    event.respondWith(networkFirst(req, DATA_CACHE));
    return;
  }
  /* صفحة الموقع */
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, SHELL_CACHE, 'index.html'));
    return;
  }
  /* صور المنتجات والأماكن: من الكاش الأول */
  if (req.destination === 'image') {
    event.respondWith(cacheFirst(req, IMG_CACHE));
    return;
  }
  /* ملفات الموقع نفسه */
  if (new URL(url).origin === location.origin) {
    event.respondWith(staleWhileRevalidate(req, SHELL_CACHE));
  }
});

function networkFirst(req, cacheName, fallbackUrl) {
  return caches.open(cacheName).then(function (cache) {
    return fetch(req, { cache: 'no-store' }).then(function (res) {
      if (res && (res.ok || res.type === 'opaque')) {
        var copy = res.clone();
        cache.put(req.url, copy).catch(function () {});
      }
      return res;
    }).catch(function () {
      return cache.match(req.url).then(function (hit) {
        if (hit) return hit;
        if (fallbackUrl) return caches.match(fallbackUrl);
        return new Response(JSON.stringify({ error: 'offline' }), {
          status: 503, headers: { 'Content-Type': 'application/json' }
        });
      });
    });
  });
}

function cacheFirst(req, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) {
          var copy = res.clone();
          cache.put(req, copy).catch(function () {});
        }
        return res;
      }).catch(function () {
        return new Response('', { status: 504 });
      });
    });
  });
}

function staleWhileRevalidate(req, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          cache.put(req, copy).catch(function () {});
        }
        return res;
      }).catch(function () { return null; });
      return hit || net || new Response('', { status: 504 });
    });
  });
}
