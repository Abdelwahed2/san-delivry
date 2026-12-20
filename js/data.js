/* ============================================================
   طبقة البيانات: تحميل الأماكن والطيارين، الحفظ المحلي، السلة
   ============================================================ */
(function () {
  'use strict';
  var CFG = window.MENU_CONFIG || {};
  var BASE = CFG.storageKey || 'sandev';
  var DRAFT_KEY = BASE + '.draft.v1';
  var CART_KEY = BASE + '.cart.v1';
  var CUR = CFG.currency || 'ج.م';

  function uid(prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }
  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function egp(v) {
    var n = Math.round(num(v) * 100) / 100;
    var s = (n % 1 === 0) ? String(n) : n.toFixed(2);
    return s + ' ' + CUR;
  }
  function digits(v) { return String(v == null ? '' : v).replace(/\D/g, ''); }

  /* رقم واتساب بالصيغة الدولية: 201098658847 */
  function waNumber(v) {
    var d = digits(v);
    if (d.indexOf('00') === 0) d = d.slice(2);
    if (d.charAt(0) === '0') d = '20' + d.slice(1);
    return d;
  }

  /* ---------- التحميل ---------- */
  function emptyDoc() {
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      store: {
        name: 'دليفري صان الحجر',
        kicker: 'توصيل من الكافيهات والمطاعم · صان الحجر',
        tagline: 'اختار من أي كافيه أو مطعم، حدد الطيار، وابعته على واتساب.',
        logo: 'assets/logo.svg',
        notice: ''
      },
      places: [],
      drivers: []
    };
  }

  function normalize(doc) {
    var c = doc && typeof doc === 'object' ? doc : {};
    var out = emptyDoc();
    out.version = 1;
    out.updatedAt = c.updatedAt || out.updatedAt;
    out.__base = c.__base || null;
    var st = c.store && typeof c.store === 'object' ? c.store : {};
    ['name', 'kicker', 'tagline', 'logo', 'notice'].forEach(function (k) {
      if (typeof st[k] === 'string') out.store[k] = st[k];
    });

    var places = Array.isArray(c.places) ? c.places : [];
    out.places = places.filter(function (p) { return p && p.name; }).map(function (p, i) {
      return {
        id: p.id || uid('pl'),
        name: String(p.name),
        desc: p.desc ? String(p.desc) : '',
        logo: p.logo ? String(p.logo) : '',
        menuUrl: p.menuUrl ? String(p.menuUrl).trim() : '',
        address: p.address ? String(p.address) : '',
        area: p.area ? String(p.area) : '',
        phone: p.phone ? String(p.phone) : '',
        whatsapp: p.whatsapp ? String(p.whatsapp) : '',
        active: p.active !== false,
        sort: isFinite(num(p.sort)) && num(p.sort) ? num(p.sort) : (i + 1)
      };
    });
    out.places.sort(function (a, b) { return a.sort - b.sort; });

    var drivers = Array.isArray(c.drivers) ? c.drivers : [];
    out.drivers = drivers.filter(function (d) { return d && d.name; }).map(function (d) {
      return {
        id: d.id || uid('dr'),
        name: String(d.name),
        phone: d.phone ? String(d.phone) : '',
        price: num(d.price),
        area: d.area ? String(d.area) : '',
        note: d.note ? String(d.note) : '',
        active: d.active !== false
      };
    });
    return out;
  }

  function readJson(key) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  }
  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }
  function readDraft() { return readJson(DRAFT_KEY); }
  function saveDraft(doc) {
    doc.updatedAt = new Date().toISOString();
    writeJson(DRAFT_KEY, doc);
    return doc.updatedAt;
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (e) {} }

  function loadDemo() {
    if (window.MENU_DEMO) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = 'js/demo-data.js';
      s.onload = function () { resolve(true); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    });
  }

  function fetchJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  /* ملف الأماكن المنشور — احتياطي لو الصفحة مفتوحة من مكان مش
     شايف ملف المشروع (زي الإدارة مفتوحة من مجلد على الموبايل) */
  var LIVE_DATA_URL = CFG.liveDataUrl || '';
  function fetchLive() {
    if (!LIVE_DATA_URL || LIVE_DATA_URL.indexOf('USERNAME') >= 0 || LIVE_DATA_URL.indexOf('/REPO/') >= 0) return Promise.resolve(null);
    try {
      var u = new URL(LIVE_DATA_URL, location.href);
      if (location.protocol !== 'file:' && location.origin === u.origin) return Promise.resolve(null);
    } catch (e) { return Promise.resolve(null); }
    return fetchJson(LIVE_DATA_URL).catch(function () { return null; });
  }

  /* التحميل: ملف المشروع أولاً، وبعده ملف الموقع المنشور، وبعده
     مسودة الأدمن لو أحدث، وبعده نسخة تجريبية */
  function load() {
    var draft = readDraft();
    return fetchJson('data/places.json').then(function (remote) {
      return pick(remote, draft, 'file');
    }).catch(function () {
      return fetchLive().then(function (live) {
        if (live) return pick(live, draft, 'live');
        return loadDemo().then(function () { return pick(null, draft); });
      });
    });
  }
  function pick(remote, draft, src) {
    src = src || 'file';
    var r = remote ? normalize(remote) : null;
    var d = draft ? normalize(draft) : null;
    var out, data;
    if (r && d) {
      out = (new Date(d.updatedAt) > new Date(r.updatedAt)) ? 'draft' : src;
      data = out === 'draft' ? d : r;
    } else if (r) { out = src; data = r; }
    else if (d) { out = 'draft'; data = d; }
    else { out = 'demo'; data = normalize(window.MENU_DEMO || emptyDoc()); }
    data.__source = out;
    return data;
  }

  /* ---------- التصدير ---------- */
  function toJsonText(doc) {
    var clean = JSON.parse(JSON.stringify(doc));
    delete clean.__source;
    delete clean.__base;
    clean.version = 1;
    clean.updatedAt = new Date().toISOString();
    return JSON.stringify(clean, null, 2);
  }
  function download(filename, text, mime) {
    var blob = new Blob([text], { type: (mime || 'application/json') + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function exportFile(doc) { download('places.json', toJsonText(doc), 'application/json'); }

  /* ---------- السلة ---------- */
  function readCart() {
    var c = readJson(CART_KEY);
    return Array.isArray(c) ? c : [];
  }
  function saveCart(items) { writeJson(CART_KEY, items || []); }

  window.MenuStore = {
    uid: uid, num: num, egp: egp, digits: digits, waNumber: waNumber,
    load: load, normalize: normalize, emptyDoc: emptyDoc,
    readDraft: readDraft, saveDraft: saveDraft, clearDraft: clearDraft,
    toJsonText: toJsonText, exportFile: exportFile, download: download,
    readCart: readCart, saveCart: saveCart,
    DRAFT_KEY: DRAFT_KEY, CART_KEY: CART_KEY
  };
})();
