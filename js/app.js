/* ============================================================
   واجهة العميل: الأماكن، المنيو، السلة، الطيار، الإرسال
   ============================================================ */
(function () {
  'use strict';
  var S = window.MenuStore, M = window.Menus, CFG = window.MENU_CONFIG || {};
  var CUR = CFG.currency || 'ج.م';

  var doc = null;              /* الأماكن والطيارين */
  var cart = [];
  var activePlace = null;      /* المكان المفتوح */
  var activeCat = 'all';
  var product = null;          /* المنتج المفتوح */
  var prodQty = 1;
  var prodChoice = {};         /* optionId -> [choiceId] */
  var toastTimer = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(v) { return S.egp(v); }
  function num(v) { return S.num(v); }
  function places() { return (doc && doc.places) || []; }
  function drivers() {
    return ((doc && doc.drivers) || []).filter(function (d) { return d.active !== false && S.digits(d.phone); });
  }
  function placeById(id) {
    var list = places();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function cachedMenu(place) { return M.get(place); }
  function placeWa(place) {
    var m = cachedMenu(place);
    var w = (m && m.store.whatsapp) || place.whatsapp || '';
    return S.waNumber(w);
  }
  function placeAddress(place) {
    var m = cachedMenu(place);
    return place.address || (m && m.store.address) || '';
  }
  /* صور المنتجات تتخزن على الجهاز بعد ما المنيو يفتح — مش قبل كده */
  function warmImages(menu) {
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return;
    var urls = menu.products.map(function (pr) { return pr.image; }).filter(Boolean).slice(0, 30);
    if (!urls.length) return;
    try { navigator.serviceWorker.controller.postMessage({ type: 'warm', urls: urls }); } catch (e) {}
  }

  var ICON = {
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1.2 11a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7 2 2 0 0 1 6.5 3.5Z"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'
  };

  function toast(msg, ok) {
    var t = $('toast');
    t.querySelector('span').textContent = msg;
    t.classList.toggle('ok', !!ok);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  /* ================= التحميل ================= */
  function init() {
    cart = S.readCart();
    S.load().then(function (d) {
      doc = d;
      paintHeader();
      renderPlaces();
      updateCartBadge();
    }).catch(function (e) {
      $('placesEmpty').hidden = false;
      $('placesEmpty').querySelector('b').textContent = 'مش قادر أحمّل الأماكن';
      $('placesEmpty').lastChild.textContent = (e && e.message) || '';
    });
    bind();
  }

  function paintHeader() {
    var st = (doc && doc.store) || {};
    $('brandName').textContent = st.name || 'دليفري';
    $('footName').textContent = st.name || 'دليفري';
    $('heroTitle').textContent = st.name || 'دليفري';
    $('heroKicker').textContent = st.kicker || '';
    $('heroTagline').textContent = st.tagline || '';
    if (st.logo) { $('brandLogo').src = st.logo; $('footLogo').src = st.logo; }
    var support = S.waNumber(CFG.supportWhatsapp);
    var lines = [];
    lines.push(ICON.pin + '<span>صان الحجر وضواحيها</span>');
    if (support) {
      lines.push('<a href="https://wa.me/' + support + '" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:7px">' +
        ICON.phone + '<span dir="ltr">' + esc('+' + support) + '</span></a>');
    }
    $('footLines').innerHTML = lines.join('');
    if (st.notice) {
      var n = document.createElement('div');
      n.className = 'notice';
      n.textContent = st.notice;
      document.querySelector('main').before(n);
    }
  }

  /* ================= قائمة الأماكن ================= */
  function renderPlaces() {
    var q = ($('searchInput').value || '').trim().toLowerCase();
    var root = $('placesRoot');
    var list = places().filter(function (p) {
      if (p.active === false) return false;
      if (!q) return true;
      return (p.name + ' ' + (p.desc || '') + ' ' + (p.address || '')).toLowerCase().indexOf(q) >= 0;
    });
    $('placesCount').textContent = list.length ? list.length + ' مكان' : '';
    $('placesEmpty').hidden = list.length > 0;
    root.innerHTML = list.map(function (p) {
      var logo = p.logo || 'assets/logo.svg';
      var addr = p.address || '';
      var ready = !!cachedMenu(p);
      return '<button class="place" type="button" data-place="' + esc(p.id) + '">' +
        '<span class="place-top">' +
          '<img class="place-logo" src="' + esc(logo) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'assets/logo.svg\'">' +
          '<span class="place-main">' +
            '<span class="place-name">' + esc(p.name) + '</span>' +
            (p.desc ? '<span class="place-desc">' + esc(p.desc) + '</span>' : '') +
            '<span class="place-meta">' +
              (addr ? '<span>' + ICON.pin + esc(addr) + '</span>' : '') +
              (ready ? '<span>' + ICON.bag + 'المنيو محفوظ على جهازك</span>' : '') +
            '</span>' +
          '</span>' +
        '</span>' +
        '<span class="place-foot">' +
          '<span class="place-go">شوف المنيو' + ICON.arrow + '</span>' +
        '</span>' +
      '</button>';
    }).join('');
  }

  /* ================= منيو المكان ================= */
  function openPlace(placeId) {
    var p = placeById(placeId);
    if (!p) return;
    if (!p.menuUrl) { toast('المكان ده ملوش منيو لسه'); return; }
    activePlace = p;
    activeCat = 'all';
    var cached = cachedMenu(p);
    if (cached) { renderMenuSheet(p, cached); openSheet('menuSheet'); }
    else { paintMenuHead(p, null); showMenuLoading(); openSheet('menuSheet'); }

    M.load(p).then(function (res) {
      if (!activePlace || activePlace.id !== p.id) return;   /* قفل المكان أو فتح غيره */
      if (res.ok) { renderMenuSheet(p, res.menu); warmImages(res.menu); }
      else if (!cached) { showMenuError(res.error); }
      else { toast('مش قادر أحدّث المنيو — دي آخر نسخة محفوظة'); }
    });
  }

  function paintMenuHead(p, menu) {
    var logo = (menu && menu.store.logo) || p.logo || 'assets/logo.svg';
    $('menuLogo').src = logo;
    $('menuName').textContent = p.name || (menu && menu.store.name) || '';
    var meta = [];
    var addr = p.address || (menu && menu.store.address);
    if (addr) meta.push(addr);
    if (menu && menu.store.hours) meta.push(menu.store.hours);
    $('menuMeta').textContent = meta.join(' · ');
  }

  function showMenuLoading() {
    $('menuCats').innerHTML = '';
    $('menuList').innerHTML = '<div class="menu-loading"><span class="spinner"></span><b>بنجيب المنيو…</b></div>';
  }

  function showMenuError(msg) {
    $('menuCats').innerHTML = '';
    $('menuList').innerHTML = '<div class="empty-state"><b>المنيو مش متاح دلوقتي</b>' +
      esc(msg || 'المكان ده مش بيرد علينا. جرّب تاني بعد شوية.') +
      '<div style="margin-top:14px"><button class="btn btn-outline" type="button" id="menuRetry">جرّب تاني</button></div></div>';
    var b = $('menuRetry');
    if (b) b.addEventListener('click', function () { if (activePlace) { showMenuLoading(); openPlace(activePlace.id); } });
  }

  function renderMenuSheet(p, menu) {
    paintMenuHead(p, menu);

    var cats = [{ id: 'all', name: 'الكل' }].concat(menu.categories);
    $('menuCats').innerHTML = cats.map(function (c) {
      return '<button class="chip' + (c.id === activeCat ? ' active' : '') + '" type="button" data-cat="' + esc(c.id) + '">' + esc(c.name) + '</button>';
    }).join('');

    renderMenuList(menu);
  }

  function renderMenuList(menu) {
    var list = menu.products.filter(function (pr) { return activeCat === 'all' || pr.categoryId === activeCat; });
    $('menuList').innerHTML = list.length ? '<div class="products">' + list.map(function (pr) {
      var opts = (pr.options || []).length ? '<span class="card-options">فيه خيارات</span>' : '';
      return '<article class="card' + (pr.available ? '' : ' is-off') + '">' +
        '<div class="card-media">' + (pr.image ? '<img loading="lazy" decoding="async" src="' + esc(pr.image) + '" alt="">' : '') +
          (pr.available ? '' : '<span class="soldout">مش متاح</span>') + '</div>' +
        '<div class="card-body">' +
          '<div class="card-name">' + esc(pr.name) + '</div>' +
          (pr.desc ? '<div class="card-desc">' + esc(pr.desc) + '</div>' : '') +
          opts +
          '<div class="card-foot"><span class="price">' + money(pr.price) + '</span>' +
            (pr.available
              ? '<button class="add-btn" type="button" data-prod="' + esc(pr.id) + '" aria-label="أضف">' + ICON.plus + '</button>'
              : '') +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('') + '</div>' : '<div class="empty-state"><b>مفيش أصناف في القسم ده</b></div>';
  }

  /* ================= منتج ================= */
  /* ---------- الافتراضي في خيارات المنتج ----------
     لو المكان ناشر افتراضي في ملف المنيو، بنستخدمه. لو مكتبش،
     المشروبات الساخنة بتبدأ بمستوى السكر اللي في الإعدادات
     (وسط)، وغيرها بيفضل من غير اختيار لحد ما الزبون يختار. */
  function isSugarGroup(o) {
    return !!o && (o.id === 'o_sugar' || /\u0633\u0643\u0631/.test(o.name || ''));
  }
  function isHotProduct(p) {
    if (!p) return false;
    var ids = CFG.hotCategoryIds || [];
    if (ids.indexOf(p.categoryId) >= 0) return true;
    var re = CFG.hotCategoryMatch ? new RegExp(CFG.hotCategoryMatch, 'i') : null;
    if (!re) return false;
    var m = cachedMenu(activePlace);
    var cat = ((m && m.categories) || []).filter(function (c) { return c.id === p.categoryId; })[0];
    return !!(cat && re.test(cat.name || ''));
  }
  function defaultChoiceFor(o) {
    if (!o || o.multi) return '';
    if (o.defaultId) {
      var hit = (o.choices || []).filter(function (c) { return c.id === o.defaultId; })[0];
      if (hit) return hit.id;
    }
    if (isSugarGroup(o) && isHotProduct(product)) {
      var pref = CFG.hotSugarDefault || '';
      var sugar = (o.choices || []).filter(function (c) { return c.name === pref; })[0];
      if (sugar) return sugar.id;
    }
    return '';
  }

  function openProduct(productId) {
    if (!activePlace) return;
    var m = cachedMenu(activePlace);
    if (!m) return;
    product = m.products.filter(function (p) { return p.id === productId; })[0];
    if (!product) return;
    prodQty = 1;
    prodChoice = {};
    (product.options || []).forEach(function (o) { prodChoice[o.id] = []; });

    $('prodFrom').textContent = activePlace.name;
    $('prodImg').src = product.image || '';
    $('prodImg').parentNode.hidden = !product.image;
    $('prodName').textContent = product.name;
    $('prodDesc').textContent = product.desc || '';
    $('prodDesc').hidden = !product.desc;

    $('prodOptions').innerHTML = (product.options || []).map(function (o) {
      var pills = o.choices.map(function (c) {
        var type = o.multi ? 'checkbox' : 'radio';
        return '<label class="opt-pill"><input type="' + type + '" name="opt_' + esc(o.id) + '" value="' + esc(c.id) + '" data-opt="' + esc(o.id) + '">' +
          esc(c.name) + (c.price ? ' <span class="delta">+' + num(c.price) + '</span>' : '') + '</label>';
      }).join('');
      return '<div class="opt-group" data-group="' + esc(o.id) + '">' +
        '<div class="opt-head"><b>' + esc(o.name) + '</b>' + (o.required ? '<em>مطلوب</em>' : '') + '</div>' +
        '<div class="opt-list">' + pills + '</div></div>';
    }).join('');

    (product.options || []).forEach(function (o) {
      var d = defaultChoiceFor(o);
      if (!d) return;
      prodChoice[o.id] = [d];
      var inp = $('prodOptions').querySelector('input[name="opt_' + o.id + '"][value="' + d + '"]');
      if (inp) inp.checked = true;
    });

    $('prodQty').textContent = '1';
    paintProdPrice();
    openSheet('prodSheet');
  }

  function chosenOptions() {
    var out = [];
    if (!product) return out;
    (product.options || []).forEach(function (o) {
      (prodChoice[o.id] || []).forEach(function (cid) {
        var c = o.choices.filter(function (x) { return x.id === cid; })[0];
        if (c) out.push({ group: o.name, name: c.name, price: num(c.price) });
      });
    });
    return out;
  }
  function prodUnitPrice() {
    return num(product ? product.price : 0) + chosenOptions().reduce(function (s, o) { return s + num(o.price); }, 0);
  }
  function paintProdPrice() {
    $('prodQty').textContent = String(prodQty);
    $('prodPrice').textContent = money(prodUnitPrice() * prodQty);
  }

  function addProduct() {
    if (!product || !activePlace) return;
    var missing = (product.options || []).filter(function (o) {
      return o.required && !(prodChoice[o.id] || []).length;
    });
    if (missing.length) { toast('اختار ' + missing[0].name + ' الأول'); return; }
    var opts = chosenOptions();
    var key = product.id + '|' + opts.map(function (o) { return o.group + ':' + o.name; }).sort().join('|');
    var found = cart.filter(function (it) { return it.key === key && it.placeId === activePlace.id; })[0];
    if (found) found.qty += prodQty;
    else {
      cart.push({
        key: key, placeId: activePlace.id, placeName: activePlace.name,
        productId: product.id, name: product.name, price: num(product.price),
        qty: prodQty, opts: opts, note: ''
      });
    }
    S.saveCart(cart);
    updateCartBadge();
    closeSheets();
    toast('اتضاف للسلة', true);
  }

  /* ================= السلة ================= */
  function cartSubtotal() {
    return cart.reduce(function (s, it) {
      var unit = num(it.price) + (it.opts || []).reduce(function (a, o) { return a + num(o.price); }, 0);
      return s + unit * it.qty;
    }, 0);
  }
  function cartCount() { return cart.reduce(function (s, it) { return s + it.qty; }, 0); }
  function updateCartBadge() {
    var n = cartCount();
    var el = $('cartCount');
    el.textContent = String(n);
    el.hidden = n === 0;
  }

  function renderCart() {
    var groups = {};
    var order = [];
    cart.forEach(function (it) {
      if (!groups[it.placeId]) { groups[it.placeId] = []; order.push(it.placeId); }
      groups[it.placeId].push(it);
    });
    $('cartEmpty').hidden = cart.length > 0;
    $('cartList').innerHTML = order.map(function (pid) {
      var p = placeById(pid);
      var items = groups[pid];
      var total = items.reduce(function (s, it) {
        return s + (num(it.price) + (it.opts || []).reduce(function (a, o) { return a + num(o.price); }, 0)) * it.qty;
      }, 0);
      return '<div class="place-group">' +
        '<div class="place-group-head"><span>' + esc((p && p.name) || items[0].placeName) + '</span><small>' + money(total) + '</small></div>' +
        '<div class="place-group-body">' + items.map(function (it) {
          var opts = (it.opts || []).map(function (o) { return o.group + ': ' + o.name; }).join(' · ');
          return '<div class="cart-line" data-key="' + esc(it.key + '@' + it.placeId) + '">' +
            '<div class="cart-line-main">' +
              '<div class="cart-line-name">' + esc(it.name) + '</div>' +
              (opts ? '<div class="cart-line-opts">' + esc(opts) + '</div>' : '') +
              '<div class="cart-line-row">' +
                '<div class="qty"><button type="button" data-act="minus">−</button><b>' + it.qty + '</b><button type="button" data-act="plus">+</button></div>' +
                '<span class="price">' + money((num(it.price) + (it.opts || []).reduce(function (a, o) { return a + num(o.price); }, 0)) * it.qty) + '</span>' +
              '</div>' +
            '</div>' +
            '<button class="icon-btn" type="button" data-act="del" aria-label="شيل"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
          '</div>';
        }).join('') + '</div></div>';
    }).join('');
    $('totals').innerHTML = cart.length
      ? '<div class="row"><span>الأصناف</span><span>' + money(cartSubtotal()) + '</span></div>' +
        '<div class="row grand"><span>الإجمالي</span><span>' + money(cartSubtotal()) + '</span></div>'
      : '';
    $('toCheckout').disabled = !cart.length;
  }

  function cartLineKey(el) {
    var line = el.closest('.cart-line');
    return line ? line.getAttribute('data-key') : '';
  }
  function cartOp(el, act) {
    var key = cartLineKey(el);
    var parts = key.split('@');
    var it = cart.filter(function (x) { return x.key === parts[0] && x.placeId === parts[1]; })[0];
    if (!it) return;
    if (act === 'plus') it.qty += 1;
    else if (act === 'minus') { it.qty -= 1; if (it.qty < 1) cart = cart.filter(function (x) { return x !== it; }); }
    else if (act === 'del') cart = cart.filter(function (x) { return x !== it; });
    S.saveCart(cart);
    updateCartBadge();
    renderCart();
  }

  /* ================= الشيك أوت ================= */
  /* رقم الطيار بيتخزن بالصيغة الدولية (2010…) وبيتعرض بالصيغة المحلية (010…) */
  function prettyPhone(v) {
    var d = S.digits(v);
    if (d.indexOf('20') === 0 && d.length === 12) return '0' + d.slice(2);
    return d;
  }

  function renderDrivers() {
    var list = drivers();
    var box = $('driverList');
    $('driverEmpty').hidden = list.length > 0;
    box.innerHTML = list.map(function (d, i) {
      var tel = S.digits(d.phone);
      return '<label class="driver">' +
        '<input type="radio" name="driver" value="' + esc(d.id) + '"' + (i === 0 ? '' : '') + '>' +
        '<span class="driver-main">' +
          '<span class="driver-name">' + esc(d.name) + '</span>' +
          '<span class="driver-meta"><span dir="ltr">' + esc(prettyPhone(tel)) + '</span>' + (d.area ? ' · ' + esc(d.area) : '') + (d.note ? ' · ' + esc(d.note) : '') + '</span>' +
        '</span>' +
        '<span class="driver-price">' + money(d.price) + '</span>' +
        '<a class="driver-call" href="tel:+' + esc(tel) + '" aria-label="اتصل بالطيار" onclick="event.stopPropagation()">' + ICON.phone + '</a>' +
      '</label>';
    }).join('');
  }
  function selectedDriver() {
    var r = document.querySelector('input[name=driver]:checked');
    if (!r) return null;
    return drivers().filter(function (d) { return d.id === r.value; })[0] || null;
  }
  function checkoutTotals() {
    var sub = cartSubtotal();
    var d = selectedDriver();
    var fee = d ? num(d.price) : 0;
    $('totals').innerHTML =
      '<div class="row"><span>الأصناف</span><span>' + money(sub) + '</span></div>' +
      (d
        ? '<div class="row"><span>التوصيل — ' + esc(d.name) + '</span><span>' + money(fee) + '</span></div>'
        : '<div class="row"><span>التوصيل</span><span>اختار الطيار</span></div>') +
      '<div class="row grand"><span>الإجمالي اللي هتدفعه</span><span>' + money(sub + fee) + '</span></div>';
  }

  function showCheckout() {
    if (!cart.length) return;
    renderDrivers();
    showView('checkout');
    checkoutTotals();
  }

  /* ================= الإرسال ================= */
  function buildPlacePart(place, items, customer) {
    var L = [];
    L.push('*طلب من ' + place.name + '* 🧾');
    if (customer.name) L.push('👤 ' + customer.name);
    if (customer.phone) L.push('📱 ' + customer.phone);
    if (customer.address) L.push('📍 ' + customer.address);
    L.push('──────────');
    items.forEach(function (it, i) {
      var unit = num(it.price) + (it.opts || []).reduce(function (a, o) { return a + num(o.price); }, 0);
      L.push((i + 1) + ') ' + it.name + ' × ' + it.qty);
      (it.opts || []).forEach(function (o) { L.push('   • ' + o.group + ': ' + o.name + (o.price ? ' (+' + num(o.price) + ')' : '')); });
      L.push('   = ' + money(unit * it.qty));
    });
    L.push('──────────');
    L.push('المجموع: ' + money(items.reduce(function (s, it) {
      return s + (num(it.price) + (it.opts || []).reduce(function (a, o) { return a + num(o.price); }, 0)) * it.qty;
    }, 0)));
    return L.join('\n');
  }

  function buildDriverMessage(driver, customer) {
    var groups = {}, order = [];
    cart.forEach(function (it) {
      if (!groups[it.placeId]) { groups[it.placeId] = []; order.push(it.placeId); }
      groups[it.placeId].push(it);
    });
    var sub = cartSubtotal();
    var fee = num(driver.price);
    var L = [];
    L.push('*أوردر جديد* 🧾');
    L.push('👤 الاسم: ' + (customer.name || '—'));
    L.push('📱 الموبايل: ' + (customer.phone || '—'));
    L.push('📍 العنوان: ' + (customer.address || '—'));
    if (customer.notes) L.push('📝 ملاحظات: ' + customer.notes);
    L.push('');
    order.forEach(function (pid) {
      var p = placeById(pid) || { name: groups[pid][0].placeName };
      var items = groups[pid];
      var addr = placeAddress(p);
      var part = buildPlacePart(p, items, customer);
      var wa = placeWa(p);
      L.push('━━━━━━━━━━');
      L.push('🏬 *' + p.name + '*' + (addr ? ' — ' + addr : ''));
      items.forEach(function (it, i) {
        var unit = num(it.price) + (it.opts || []).reduce(function (a, o) { return a + num(o.price); }, 0);
        L.push((i + 1) + ') ' + it.name + ' × ' + it.qty + ' = ' + money(unit * it.qty));
        (it.opts || []).forEach(function (o) { L.push('   • ' + o.group + ': ' + o.name); });
      });
      var pTotal = items.reduce(function (s, it) {
        return s + (num(it.price) + (it.opts || []).reduce(function (a, o) { return a + num(o.price); }, 0)) * it.qty;
      }, 0);
      L.push('   المجموع: ' + money(pTotal));
      if (wa) L.push('📲 ابعت للمكان: https://wa.me/' + wa + '?text=' + encodeURIComponent(part));
      else L.push('⚠️ مفيش رقم واتساب للمكان ده — كلّمه انت.');
    });
    L.push('━━━━━━━━━━');
    L.push('الأصناف: ' + money(sub));
    L.push('التوصيل (' + driver.name + '): ' + money(fee));
    L.push('*الإجمالي اللي تحصّله: ' + money(sub + fee) + '*');
    return L.join('\n');
  }

  function sendOrder() {
    if (!cart.length) return;
    var list = drivers();
    if (!list.length) { toast('مفيش طيارين متاحين دلوقتي'); return; }
    var driver = selectedDriver();
    if (!driver) { toast('اختار الطيار الأول'); return; }

    var name = $('cName').value.trim();
    var phone = S.digits($('cPhone').value);
    var address = $('cAddress').value.trim();
    var notes = $('cNotes').value.trim();
    var ok = true;
    $('phoneErr').classList.remove('show');
    $('addressErr').classList.remove('show');
    if (phone.length < 10) { $('phoneErr').classList.add('show'); $('cPhone').classList.add('invalid'); ok = false; }
    if (!address) { $('addressErr').classList.add('show'); $('cAddress').classList.add('invalid'); ok = false; }
    if (!ok) return;

    var msg = buildDriverMessage(driver, { name: name, phone: phone, address: address, notes: notes });
    var num = S.waNumber(driver.phone);
    var url = 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg);
    var appUrl = 'whatsapp://send?phone=' + num + '&text=' + encodeURIComponent(msg);
    window.__lastWaUrl = url;
    $('waFallback').href = url;

    try {
      localStorage.setItem(S.CART_KEY + '.customer', JSON.stringify({ name: name, phone: phone, address: address }));
    } catch (e) {}

    showView('sent');
    var appWindow = window.open(appUrl, '_blank');
    var onVis = function () {
      if (document.hidden) { clearTimeout(t); document.removeEventListener('visibilitychange', onVis); }
    };
    var t = setTimeout(function () {
      document.removeEventListener('visibilitychange', onVis);
      if (!document.hidden) {
        if (appWindow && !appWindow.closed) appWindow.location.href = url;
        else window.location.href = url;
      }
    }, 1500);
    document.addEventListener('visibilitychange', onVis);
    cart = []; S.saveCart(cart); updateCartBadge(); renderCart();
    $('cNotes').value = '';
  }

  /* ================= الدرج والشيت ================= */
  function showView(v) {
    $('cartView').hidden = v !== 'cart';
    $('checkoutView').hidden = v !== 'checkout';
    $('sentView').hidden = v !== 'sent';
    $('drawerTitle').textContent = v === 'checkout' ? 'بيانات الطلب' : v === 'sent' ? 'تم' : 'سلة الطلب';
    $('toCheckout').hidden = v !== 'cart';
    $('sendWa').hidden = v !== 'checkout';
    $('drawerFoot').hidden = v === 'sent';
    if (v === 'cart') renderCart();
    if (v === 'checkout') checkoutTotals();
  }
  function openDrawer() {
    $('drawer').classList.add('open');
    $('drawer').setAttribute('aria-hidden', 'false');
    $('scrim').classList.add('show');
    document.body.classList.add('no-scroll');
    showView('cart');
  }
  function closeDrawer() {
    $('drawer').classList.remove('open');
    $('drawer').setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.sheet.open')) {
      $('scrim').classList.remove('show');
      document.body.classList.remove('no-scroll');
    }
  }
  function openSheet(id) {
    $(id).classList.add('open');
    $(id).setAttribute('aria-hidden', 'false');
    $('scrim').classList.add('show');
    document.body.classList.add('no-scroll');
  }
  function closeSheets() {
    ['menuSheet', 'prodSheet'].forEach(function (id) {
      var el = $(id);
      if (el) { el.classList.remove('open'); el.setAttribute('aria-hidden', 'true'); }
    });
    if (!$('drawer').classList.contains('open')) {
      $('scrim').classList.remove('show');
      document.body.classList.remove('no-scroll');
    }
  }

  /* ================= الربط ================= */
  function bind() {
    $('placesRoot').addEventListener('click', function (e) {
      var card = e.target.closest('.place');
      if (!card || card.disabled) return;
      openPlace(card.getAttribute('data-place'));
    });
    $('searchInput').addEventListener('input', renderPlaces);
    $('menuClose').addEventListener('click', closeSheets);
    $('prodClose').addEventListener('click', closeSheets);
    $('scrim').addEventListener('click', function () { closeSheets(); closeDrawer(); });
    $('menuCats').addEventListener('click', function (e) {
      var chip = e.target.closest('.chip');
      if (!chip) return;
      activeCat = chip.getAttribute('data-cat');
      var m = activePlace ? cachedMenu(activePlace) : null;
      if (!m) return;
      Array.prototype.forEach.call($('menuCats').children, function (c) { c.classList.toggle('active', c === chip); });
      renderMenuList(m);
    });
    $('menuList').addEventListener('click', function (e) {
      var btn = e.target.closest('.add-btn');
      if (btn) { openProduct(btn.getAttribute('data-prod')); return; }
      var card = e.target.closest('.card');
      if (card) {
        var add = card.querySelector('.add-btn');
        if (add) openProduct(add.getAttribute('data-prod'));
      }
    });
    $('prodOptions').addEventListener('change', function (e) {
      var input = e.target;
      if (!input || !input.getAttribute) return;
      var gid = input.getAttribute('data-opt');
      if (!gid) return;
      var group = (product.options || []).filter(function (o) { return o.id === gid; })[0];
      if (!group) return;
      if (group.multi) {
        var arr = prodChoice[gid] || [];
        if (input.checked) arr.push(input.value);
        else arr = arr.filter(function (v) { return v !== input.value; });
        prodChoice[gid] = arr;
      } else {
        prodChoice[gid] = [input.value];
      }
      paintProdPrice();
    });
    $('prodMinus').addEventListener('click', function () { if (prodQty > 1) { prodQty--; paintProdPrice(); } });
    $('prodPlus').addEventListener('click', function () { if (prodQty < 30) { prodQty++; paintProdPrice(); } });
    $('prodAdd').addEventListener('click', addProduct);
    $('cartBtn').addEventListener('click', openDrawer);
    $('drawerClose').addEventListener('click', closeDrawer);
    $('cartList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (btn) { cartOp(btn, btn.getAttribute('data-act')); }
    });
    $('toCheckout').addEventListener('click', showCheckout);
    $('sendWa').addEventListener('click', sendOrder);
    $('driverList').addEventListener('change', checkoutTotals);
    $('newOrder').addEventListener('click', function () { showView('cart'); closeDrawer(); });
    $('cPhone').addEventListener('input', function () { this.classList.remove('invalid'); $('phoneErr').classList.remove('show'); });
    $('cAddress').addEventListener('input', function () { this.classList.remove('invalid'); $('addressErr').classList.remove('show'); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
