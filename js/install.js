/* ============================================================
   «أضف الموقع على شاشتك»
   ------------------------------------------------------------
   - بيسجّل الـ Service Worker، بس على http/https. لو فتحت
     index.html دبل كليك (file://) مفيش تسجيل خالص والموقع
     شغال عادي زي الأول.
   - أندرويد (كروم) وكمبيوتر كروم/إيدج: بنستنى حدث
     beforeinstallprompt؛ لو المتصفح بعت الحدث، الزرار بيظهر
     وبيشغّل نافذة التسطيب الأصلية بتاعة المتصفح.
   - آيفون/آيباد: سفاري مفيش فيه نافذة زي دي، فبنعرض شرح
     بالخطوات (زر المشاركة ← إضافة إلى الشاشة الرئيسية).
   - الزرار بيختفي خلاص لو التطبيق متسطّب (وضع standalone)
     أو لو المتصفح مش بيدعم التسطيب.
   ============================================================ */
(function () {
  'use strict';

  var ua = navigator.userAgent || '';
  var isIOS = /iphone|ipad|ipod/i.test(ua) ||
              (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  /* متصفح جوه تطبيق تاني (واتساب، انستجرام…) — مفيش تسطيب منه */
  var inApp = /(WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Line\/|Twitter|MicroMessenger)/i.test(ua);
  /* سفاري نفسه (مش كروم ولا فايرفوكس ولا إيدج على الآيفون) */
  var isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|opios|chrome/i.test(ua);

  var deferred = null;      /* حدث التسطيب بتاع كروم */
  var installed = false;
  var buttons = [];
  var lastTrigger = null;
  var sheet = null;

  function $(id) { return document.getElementById(id); }

  function isStandalone() {
    var m = false;
    try {
      m = window.matchMedia('(display-mode: standalone)').matches ||
          window.matchMedia('(display-mode: fullscreen)').matches ||
          window.matchMedia('(display-mode: minimal-ui)').matches;
    } catch (e) {}
    return m || window.navigator.standalone === true;
  }

  /* هل الزرار ليه لازمة دلوقتي؟ */
  function canOffer() {
    if (installed || isStandalone()) return false;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return false;
    if (isIOS) return true;            /* آيفون: بنشرح الخطوات */
    /* الحدث دليل إن المتصفح بيدعم التسطيب، سواء على أندرويد أو الكمبيوتر */
    return !!deferred;
  }

  function refresh() {
    var show = canOffer();
    for (var i = 0; i < buttons.length; i++) buttons[i].hidden = !show;
  }

  /* ---------- تسجيل الـ Service Worker ---------- */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    /* file:// مفيش Service Worker فيه — منسجّلش خالص */
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      /* لو فيه نسخة جديدة نازلة، خليها تاخد مكان القديمة */
      if (reg && reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
      reg.addEventListener && reg.addEventListener('updatefound', function () {
        var w = reg.installing;
        if (!w) return;
        w.addEventListener('statechange', function () {
          if (w.state === 'installed' && navigator.serviceWorker.controller) {
            w.postMessage('SKIP_WAITING');
          }
        });
      });
    }).catch(function () {
      /* لو التسجيل فشل، الموقع بيفضل شغال عادي — مفيش حاجة تتعطل */
    });
  }

  /* ---------- نافذة شرح الآيفون ---------- */
  function openSheet() {
    if (!sheet) sheet = $('installSheet');
    if (!sheet) return;
    var note = $('installNote');
    if (note) {
      var msg = '';
      if (inApp) {
        msg = 'انت فاتح الموقع جوه تطبيق تاني. دوس على النقط (•••) فوق واختار «فتح في سفاري»، وبعدها كرّر الخطوات.';
      } else if (!isSafari) {
        msg = 'المتصفح ده مش بيدعم الإضافة للشاشة الرئيسية. افتح الرابط في سفاري وكرّر الخطوات.';
      }
      note.textContent = msg;
      note.hidden = !msg;
    }
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    var card = sheet.querySelector('.install-card');
    if (card) { try { card.focus({ preventScroll: true }); } catch (e) { try { card.focus(); } catch (e2) {} } }
  }

  function closeSheet() {
    if (!sheet) sheet = $('installSheet');
    if (!sheet || !sheet.classList.contains('open')) return;
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    /* منشيلش القفل لو درج السلة مفتوح */
    var drawer = $('drawer');
    if (!drawer || drawer.getAttribute('aria-hidden') !== 'false') {
      document.body.classList.remove('no-scroll');
    }
    if (lastTrigger) { try { lastTrigger.focus({ preventScroll: true }); } catch (e) {} }
  }

  /* ---------- التسطيب على أندرويد ---------- */
  function promptInstall() {
    var p = deferred;
    deferred = null;   /* الحدث بيتستخدم مرة واحدة بس */
    refresh();
    try {
      p.prompt();
      var choice = p.userChoice;
      if (choice && choice.then) {
        choice.then(function (res) {
          if (res && res.outcome === 'accepted') { installed = true; refresh(); }
        }).catch(function () {});
      }
    } catch (e) {}
  }

  function onClick(e) {
    e.preventDefault();
    lastTrigger = e.currentTarget;
    /* آيفون: مفيش نافذة تسطيب، فالشرح هو الطريقة الوحيدة */
    if (isIOS) { openSheet(); return; }
    if (deferred) { promptInstall(); return; }
  }

  /* ---------- التشغيل ---------- */
  function init() {
    buttons = Array.prototype.slice.call(document.querySelectorAll('[data-install-btn]'));
    for (var i = 0; i < buttons.length; i++) buttons[i].addEventListener('click', onClick);

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      refresh();
    });

    window.addEventListener('appinstalled', function () {
      installed = true;
      deferred = null;
      refresh();
    });

    try {
      var mq = window.matchMedia('(display-mode: standalone)');
      if (mq.addEventListener) mq.addEventListener('change', refresh);
      else if (mq.addListener) mq.addListener(refresh);
    } catch (e) {}

    var close = $('installSheetClose'), ok = $('installSheetOk');
    if (close) close.addEventListener('click', closeSheet);
    if (ok) ok.addEventListener('click', closeSheet);
    var overlay = $('installSheet');
    if (overlay) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closeSheet();
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeSheet();
    });

    refresh();

    if (document.readyState === 'complete') registerSW();
    else window.addEventListener('load', registerSW);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
