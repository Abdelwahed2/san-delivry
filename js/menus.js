/* ============================================================
   منيوهات الأماكن
   ------------------------------------------------------------
   كل مكان بينشر منيوه على لينك ثابت (نفس شكل منيو الكافيهات:
   store + categories + products).

   مهم للسرعة: مفيش أي منيو بيتحمّل قبل ما العميل يفتح المكان.
   أول ما يفتحه بنعرض آخر نسخة محفوظة على الجهاز فورًا (لو موجودة)
   وبنحدّثها من النت في الخلفية، فالمرة الجاية بيفتح في لحظة.
   ============================================================ */
(function () {
  'use strict';
  var CFG = window.MENU_CONFIG || {};
  var TIMEOUT = CFG.menuTimeoutMs || 12000;
  var BASE = (CFG.storageKey || 'sandev') + '.menu.';
  var memory = {};

  function key(place) { return BASE + place.id; }

  /* مسارات الصور جوه منيو المكان بتبقى نسبة لجذر موقعه، مش لمجلد
     data. مثال: ملف في /repo/data/products.json وصورة assets/x.webp
     معناها /repo/assets/x.webp. لو الملف مش في مجلد data، بنستخدم
     مجلد الملف نفسه. */
  function baseOf(menuUrl) {
    try {
      var u = new URL(menuUrl);
      var dir = u.pathname.replace(/[^/]*$/, '');
      if (/\/data\/$/i.test(dir)) dir = dir.replace(/data\/$/i, '');
      return u.origin + dir;
    } catch (e) { return menuUrl; }
  }
  function absolute(u, base) {
    if (!u) return '';
    if (/^(https?:|data:)/i.test(u)) return u;
    try { return new URL(u.replace(/^\//, ''), base).href; } catch (e) { return u; }
  }
  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function normalize(raw, menuUrl) {
    var d = raw && typeof raw === 'object' ? raw : {};
    var st = d.store && typeof d.store === 'object' ? d.store : {};
    var cats = Array.isArray(d.categories) ? d.categories : [];
    var prods = Array.isArray(d.products) ? d.products : [];
    var base = baseOf(menuUrl);
    var out = {
      updatedAt: d.updatedAt || '',
      store: {
        name: st.name ? String(st.name) : '',
        logo: absolute(st.logo, base),
        whatsapp: st.whatsapp ? String(st.whatsapp) : '',
        phone: st.phone ? String(st.phone) : '',
        address: st.address ? String(st.address) : '',
        hours: st.hours ? String(st.hours) : ''
      },
      categories: [],
      products: []
    };
    out.categories = cats.filter(function (c) { return c && c.name; }).map(function (c, i) {
      return { id: c.id || ('c' + i), name: String(c.name) };
    });
    var ids = out.categories.map(function (c) { return c.id; });
    out.products = prods.filter(function (p) { return p && p.name; }).map(function (p, i) {
      var opts = Array.isArray(p.options) ? p.options : [];
      var cat = p.categoryId && ids.indexOf(p.categoryId) >= 0 ? p.categoryId : (ids[0] || '');
      return {
        id: p.id || ('p' + i),
        name: String(p.name),
        desc: p.desc ? String(p.desc) : '',
        price: num(p.price),
        categoryId: cat,
        image: absolute(p.image, base),
        available: p.available !== false,
        options: opts.map(function (o, j) {
          var ch = Array.isArray(o.choices) ? o.choices : [];
          var choices = ch.filter(function (x) { return x && x.name; }).map(function (x, k) {
            return { id: x.id || ('ch' + k), name: String(x.name), price: num(x.price) };
          });
          /* الافتراضي اللي المكان ناشره، لو موجود: بالـ id أو بالاسم،
             أو علامة default على الاختيار نفسه */
          var defRaw = o.default || o.defaultChoice || o.defaultChoiceId || o.defaultId || '';
          var defId = '';
          if (defRaw && typeof defRaw !== 'object') {
            var byId = choices.filter(function (c) { return c.id === String(defRaw); })[0];
            var byName = choices.filter(function (c) { return c.name === String(defRaw); })[0];
            defId = byId ? byId.id : (byName ? byName.id : '');
          }
          if (!defId) {
            var marked = ch.filter(function (x) { return x && (x.default === true || x.isDefault === true); })[0];
            if (marked && marked.name) {
              var hit = choices.filter(function (c) { return c.name === String(marked.name); })[0];
              if (hit) defId = hit.id;
            }
          }
          return {
            id: o.id || ('o' + j),
            name: String(o.name || 'خيارات'),
            multi: !!o.multi,
            required: o.required !== false,
            defaultId: defId,
            choices: choices
          };
        })
      };
    });
    return out;
  }

  /* ---------- النسخة المحفوظة على الجهاز ---------- */
  function get(place) {
    if (!place) return null;
    if (memory[place.id]) return memory[place.id];
    try {
      var raw = localStorage.getItem(key(place));
      if (!raw) return null;
      var hit = JSON.parse(raw);
      if (!hit || !hit.menu || hit.url !== place.menuUrl) return null;   /* اللينك اتغيّر؟ النسخة القديمة ما تنفعش */
      memory[place.id] = hit.menu;
      return hit.menu;
    } catch (e) { return null; }
  }

  function save(place, menu) {
    memory[place.id] = menu;
    try {
      localStorage.setItem(key(place), JSON.stringify({ at: Date.now(), url: place.menuUrl, menu: menu }));
    } catch (e) {
      /* مفيش مساحة؟ منسيبش الصفحة تقف — المنيو شغال في الذاكرة */
    }
  }

  function savedAt(place) {
    try {
      var raw = localStorage.getItem(key(place));
      if (!raw) return 0;
      var hit = JSON.parse(raw);
      return (hit && hit.at) || 0;
    } catch (e) { return 0; }
  }

  /* ---------- التحميل من الشبكة ---------- */
  function load(place) {
    if (!place || !place.menuUrl) {
      return Promise.resolve({ ok: false, error: 'مفيش لينك منيو للمكان ده.' });
    }
    var ctrl = null, timer = null;
    var opts = { cache: 'no-store' };
    if (window.AbortController) {
      ctrl = new AbortController();
      opts.signal = ctrl.signal;
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, TIMEOUT);
    }
    return fetch(place.menuUrl, opts).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (json) {
      var menu = normalize(json, place.menuUrl);
      if (!menu.products.length) throw new Error('EMPTY');
      save(place, menu);
      return { ok: true, menu: menu };
    }).catch(function (e) {
      return {
        ok: false,
        error: (e && e.name === 'AbortError') ? 'المنيو خد وقت كبير في التحميل.' : 'منيو المكان مش متاح دلوقتي.'
      };
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      return res;
    });
  }

  function clear(place) {
    if (!place) return;
    delete memory[place.id];
    try { localStorage.removeItem(key(place)); } catch (e) {}
  }

  window.Menus = { get: get, load: load, clear: clear, savedAt: savedAt, normalize: normalize, absolute: absolute, baseOf: baseOf };
})();
