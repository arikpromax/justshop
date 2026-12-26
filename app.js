/* ===========================================================
   JUST SHOP — логіка сайту.
   Один файл на всі сторінки, гілка вибирається за data-page у <body>.
   =========================================================== */
(() => {
  'use strict';

  /* Сторінка може малюватись двічі: спершу зі збереженого каталогу,
     потім зі свіжого. Розмітку при цьому замінює нова, а от таймери й
     слухачі на вікні та документі лишаються висіти від минулого разу.
     Через це друкарська машинка в пошуку починала бити двома руками:
     два таймери писали в одне поле навперебій.
     Тому все таке тримаємо в списку й прибираємо перед новим малюванням. */
  let held = [];
  const watch = (box, type, fn, opts) => {
    box.addEventListener(type, fn, opts);
    held.push(() => box.removeEventListener(type, fn, opts));
  };
  const watchTick = (fn, ms) => {
    const id = setInterval(fn, ms);
    held.push(() => clearInterval(id));
    return id;
  };
  const release = () => { held.forEach(f => f()); held = []; };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NB = ' ';
  const money = n => Math.round(n).toLocaleString('uk-UA').replace(/\s/g, NB) + NB + 'грн';
  const page = document.body.dataset.page || '';
  /* Сайт відкрито всередині Telegram (вхід — tg.html): довантажуємо tg.js.
     У звичайному браузері inTg = false, і нічого з цього не вмикається. */
  const inTg = /[#&]tgWebAppData=/.test(location.hash) || (() => {
    try { return !!JSON.parse(sessionStorage.getItem('__telegram__initParams') || '{}').tgWebAppData; } catch (e) { return false; }
  })();
  const tgReady = !inTg ? Promise.resolve(null) : new Promise(ok => {
    const js = document.createElement('script');
    js.src = document.currentScript.src.replace('app.js', 'tg.js');
    js.onload = () => ok(window.JS_TG || null);
    js.onerror = () => ok(null);
    document.head.appendChild(js);
  });
  const byId = id => PRODUCTS.find(p => p.id === id);
  const catName = id => (CATS.find(c => c.id === id) || {}).name || '';
  const sportName = id => (SPORTS.find(s => s.id === id) || {}).name || '';
  const sportFull = id => (SPORTS.find(s => s.id === id) || {}).full || '';
  const groupName = id => (GROUPS.find(g => g.id === id) || {}).name || '';

  /* Лічильник Google Analytics (G-GHY3JJMR9Z у <head>), згодом до нього підключиться Google Ads.
     Перегляд товару, кошик, оформлення й покупка з сумою — щоб реклама вчилась на
     справжніх замовленнях. Тег заблокував браузер — сайт працює як завжди, подій просто немає. */
  const gaEvent = (ev, params) => { try { if (location.hostname !== 'localhost' && typeof window.gtag === 'function') window.gtag('event', ev, params); } catch (e) {} };
  const gaItem = (p, size, qty) => ({
    item_id: p.sku || String(p.id), item_name: p.name, item_brand: p.brand || '',
    item_category: catName(p.cat), item_variant: size || '',
    price: Math.round(priceOf(p, size)), quantity: qty || 1
  });
  let picked = { id: '', size: '' };   // обраний розмір переживає перемальовку сторінки товару
  const gaViewed = new Set();          // перегляд товару — раз на сторінку, хоч товар і перемальовується
  let gaCheckout = false;              // початок оформлення — раз на відкриття кошика
  // якщо в товару є артикул постачальника — показуємо його: за ним шукають
  // і власник, і покупець. Немає — власний номер по порядку.
  const sku = p => (p.sku ? p.sku : 'JS-' + String(PRODUCTS.indexOf(p) + 101));
  /* «Arc'teryx», «arc teryx» і «ARCTERYX» мають знаходити те саме */
  const norm = s => String(s).toLowerCase().replace(/['’ʼ`]/g, '').replace(/[^0-9a-zа-яіїєґ]+/g, ' ').trim();
  const hay = p => norm(p.brand + ' ' + p.name + ' ' + catName(p.cat) + ' ' + (p.colors || []).join(' '));
  /* «arc teryx» теж має спрацювати, тому пробіли ігноруємо в другу чергу */
  const hit = (p, s) => hay(p).includes(s) || hay(p).replace(/ /g, '').includes(s.replace(/ /g, ''));

  /* ---------- розміри ----------
     У таблиці постачальника вони писані як кому заманеться: кирилична «М»
     поряд з латинською, службове MISK замість «без розміру», ті самі
     шкарпетки то «38/42», то «38-42», обʼєм рюкзака «25L» у графі розміру.
     Без зведення до одного вигляду у фільтрі стоять два однакових на око
     розміри, і кожен показує свою половину товарів. */
  const CYR = { 'М': 'M', 'С': 'S', 'Л': 'L', 'Х': 'X', 'Т': 'T' };
  const LET = 'XS|S|M|L|XL|XXL|XXXL';
  function tidySize(raw) {
    const s = String(raw == null ? '' : raw).trim().replace(/\s+/g, ' ').replace(',', '.');
    if (!s) return '';
    if (/^(misk|misc|mics|uni|onesize|one size|без розміру|універсальний)$/i.test(s)) return 'Універсальний';
    if (/^\d+ ?[lл]$/i.test(s)) return 'Універсальний';       // «25L» — це обʼєм рюкзака
    if (/^\d+(\.\d+)?$/.test(s)) {
      const n = parseFloat(s);
      return n < 20 ? 'Універсальний' : String(n);                  // «5» — розмір мʼяча, не взуття
    }
    const u = s.toUpperCase().replace(/[МСЛХТ]/g, c => CYR[c]);
    if (new RegExp('^(' + LET + ')$').test(u)) return u;
    if (new RegExp('^(' + LET + ')[/–-](' + LET + ')$').test(u)) return u.replace(/[/–]/g, '-');
    if (/^\d{2}(\.5)?[/–-]\d{2}(\.5)?$/.test(u)) return u.replace(/[/–]/g, '-');
    if (/^\d{2}X\d{2}$/.test(u)) return u.replace('X', 'x');
    return s;
  }
  const SZ_GROUPS = [
    ['Одяг', new RegExp('^(' + LET + ')(-(' + LET + '))?$')],
    ['Взуття', /^\d{2}(\.5)?$/],
    ['Джинси, талія × довжина', /^\d{2}x\d{2}$/i],
    ['Шкарпетки', /^\d{2}-\d{2}$/],
    ['Без розміру', /./]
  ];
  const SZ_ORDER = ['XS', 'S', 'S-M', 'M', 'L', 'L-XL', 'XL', 'XXL', 'XXXL'];
  const szGroup = s => { const i = SZ_GROUPS.findIndex(([, re]) => re.test(s)); return i < 0 ? SZ_GROUPS.length - 1 : i; };
  const szCmp = (a, b) => {
    const ga = szGroup(a), gb = szGroup(b);
    if (ga !== gb) return ga - gb;
    if (ga === 0) return SZ_ORDER.indexOf(a) - SZ_ORDER.indexOf(b);
    return (parseFloat(a) || 0) - (parseFloat(b) || 0) || a.localeCompare(b, 'uk');
  };
  const tidySizes = list => {
    const out = Array.from(new Set((list || []).map(tidySize).filter(Boolean))).sort(szCmp);
    return out.length ? out : ['Універсальний'];
  };

  /* Той самий бренд у таблиці записаний по-різному — у фільтрі це два рядки. */
  const BRAND_ALIAS = { 'air jordan': 'Jordan', 'jordan brand': 'Jordan', 'nike sportswear': 'Nike', 'adidas originals': 'adidas', 'new balanse': 'New Balance', 'nb': 'New Balance' };
  const tidyBrand = b => { const k = String(b == null ? '' : b).trim(); return BRAND_ALIAS[k.toLowerCase()] || k; };

  /* ---------- чоловіче чи жіноче ----------
     Магазин тримає і те, і те, тому при першому заході питаємо один раз
     і памʼятаємо вибір. Річ без поділу — унісекс, аксесуари, шкарпетки —
     показується в обох розділах, тому нічого не губиться. */
  const AUD_KEY = 'js_aud';
  const AUD = [['m', 'Чоловіче'], ['w', 'Жіноче']];
  let aud = '';
  try { aud = localStorage.getItem(AUD_KEY) || ''; } catch (e) {}
  if (aud !== 'm' && aud !== 'w') aud = '';
  const audOk = p => !p.gender || p.gender === aud;
  let SHOWN = PRODUCTS;            // товари обраного розділу

  function setAud(a, reload) {
    aud = a;
    try { localStorage.setItem(AUD_KEY, a); } catch (e) {}
    if (reload) { location.reload(); return; }
    $$('.aud [data-aud]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.aud === aud)));
  }

  /* Питаємо один раз, поверх ще не намальованої сторінки: так вона
     малюється одразу потрібним розділом, без перезавантаження. */
  function askAud(done) {
    const m = document.createElement('div');
    m.className = 'audk';
    m.innerHTML = `<div class="audk__b">
      ${CFG.logoLight ? `<img class="audk__logo" src="${esc(CFG.logoLight)}" alt="">` : ''}
      <p class="audk__t dsp">Що показувати?</p>
      <p class="audk__d">Оберіть розділ — перемкнути його можна будь-коли вгорі сторінки.</p>
      <div class="audk__row">
        ${AUD.map(([k, n]) => `<button type="button" class="audk__c" data-aud="${k}">
          <span>${n}</span>${icon('arrow')}</button>`).join('')}
      </div>
    </div>`;
    document.body.appendChild(m);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => m.classList.add('on'));
    m.addEventListener('click', e => {
      const b = e.target.closest('[data-aud]');
      if (!b) return;
      setAud(b.dataset.aud, false);
      m.remove();
      document.body.style.overflow = prev;
      done();
    });
  }

  /* ---------- склад ----------
     Залишки ведуться в адмінці окремо по кожному розміру. Товар, для
     якого складу немає, поводиться як раніше — сайти без обліку нічого
     не втрачають. */
  const tracked = p => !!(p && p.stk);
  const avail = (p, size) => (tracked(p) ? (p.stk[size] || 0) : Infinity);
  const leftAll = p => (tracked(p) ? p.sizes.reduce((n, s) => n + avail(p, s), 0) : Infinity);
  // «під запит» — це не «немає»: такий товар возять на замовлення
  const outOfStock = p => p.stock !== false && leftAll(p) === 0;
  const lowLeft = (p, size) => tracked(p) && avail(p, size) > 0
    && avail(p, size) <= ((p.stkLow && p.stkLow[size]) || 2);
  // як розмір зветься в базі: замовлення має влучити рівно в свій рядок складу
  const dbSize = (p, size) => ((p.stkKey && p.stkKey[size]) || size);

  /* Ціна розміру. У УкрСкладі кожен розмір — окремий товар зі своєю ціною
     (Cortez 38 — 4 000, 40.5 — 5 000). Своєї немає — ціна картки. */
  const priceOf = (p, size) => (p.stkPrice && p.stkPrice[size]) || p.base || p.price;
  const oldOf = (p, size) => (p.stkPrice && p.stkPrice[size]
    ? (p.stkOld && p.stkOld[size]) || 0 : (p.base != null ? p.baseOld : p.old) || 0);
  /* Каталог, фільтр і сортування дивляться на p.price — ставимо туди
     найменшу ціну серед розмірів, які є. Різні — на плитці «від». */
  function priceFrom(p) {
    if (p.base == null) { p.base = p.price; p.baseOld = p.old; }
    const have = p.sizes.filter(x => avail(p, x) > 0);
    const list = (have.length ? have : p.sizes).map(x => ({ s: x, v: priceOf(p, x) }));
    if (!list.length) return;
    const lo = list.reduce((a, b) => (b.v < a.v ? b : a));
    p.from = list.some(x => x.v !== lo.v);
    p.price = lo.v;
    // стара ціна саме того розміру, що дає «від»: якщо найнижча ціна — акційна,
    // її видно закресленою й на плитці (09.12.2026: акція лише на одному розмірі Cortez)
    const o = oldOf(p, lo.s);
    p.old = o > lo.v ? o : 0;
  }
  // ціна на сторінці товару: розмір обрали — його ціна, ще ні — «від» (з акцією, якщо вона на ньому)
  const priceHtml = (p, size) => {
    const v = size ? priceOf(p, size) : p.price, o = size ? oldOf(p, size) : p.old;
    return (!size && p.from ? 'від ' : '') + money(v) + (o > v ? `<s>${money(o)}</s><em>−${Math.round((1 - v / o) * 100)}%</em>` : '');
  };
  const inCart = (id, size) => cart.filter(l => l.id === id && l.size === size)
    .reduce((n, l) => n + l.qty, 0);

  /* Пошта приймає відправлення до вечора, тож о десятій вечора обіцяти
     «відправка сьогодні» — обман. Після сьомої й у неділю кажемо чесно,
     коли річ поїде насправді. */
  function shipDay() {
    const d = new Date(), h = d.getHours(), wd = d.getDay();
    if (wd === 0) return 'відправка завтра';          // неділя — пошта не працює
    if (h >= 19) return wd === 6 ? 'відправка в понеділок' : 'відправка завтра';
    return 'відправка сьогодні';
  }

  function stockLine(p) {
    if (p.stock === false) return 'Немає — привеземо під запит за 3—10 днів';
    if (outOfStock(p)) return 'Зараз немає — напишіть, і привеземо під запит';
    const n = leftAll(p);
    if (tracked(p) && n <= 3) return 'Залишилось ' + n + ' — ' + shipDay();
    return 'Є в наявності, ' + shipDay();
  }

  /* Розміри в базі можуть бути записані інакше, ніж показує сайт
     (кирилична «М», «38/42»), тому зводимо обидві сторони до одного
     вигляду, а оригінальний напис памʼятаємо для замовлення. */
  function stockIn(rows) {
    if (!rows || !rows.length) return;
    const by = {};
    rows.forEach(r => {
      const k = tidySize(r.size) || 'Універсальний';
      const m = by[r.item_id] || (by[r.item_id] = { free: {}, key: {}, low: {}, price: {}, old: {} });
      const free = Math.max(0, (Number(r.qty) || 0) - (Number(r.reserved) || 0));
      m.free[k] = (m.free[k] || 0) + free;
      if (free > 0 || !m.key[k]) m.key[k] = r.size;
      m.low[k] = Math.min(m.low[k] == null ? 99 : m.low[k], Number(r.low_at) || 0);
      // своя ціна розміру — з того рядка, що є в наявності
      const pr = Number(r.price) || 0;
      if (pr > 0 && (free > 0 || !m.price[k])) { m.price[k] = pr; m.old[k] = Number(r.old_price) || 0; }
    });
    PRODUCTS.forEach(p => {
      const m = by[p.itemId];
      if (!m) return;
      /* Розмір, який є на складі, показуємо завжди — навіть якщо його немає
         в списку розмірів картки (2026-12-08: 9 розмірів на 5 картках лежали
         на складі, але кнопки не було, і купити їх було неможливо). */
      const extra = Object.keys(m.free).filter(k => m.free[k] > 0 && !p.sizes.includes(k));
      if (extra.length) {
        const real = p.sizes.length === 1 && p.sizes[0] === 'Універсальний' && !m.free['Універсальний'] ? [] : p.sizes;
        p.sizes = tidySizes(real.concat(extra));
      }
      p.stk = m.free;
      p.stkKey = m.key;
      p.stkLow = m.low;
      p.stkPrice = m.price;
      p.stkOld = m.old;
      priceFrom(p);
    });
  }

  /* ---------- кошик ---------- */
  const CART_KEY = 'js_cart_v1';
  const readCart = () => { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch (e) { return []; } };
  const writeCart = c => { try { localStorage.setItem(CART_KEY, JSON.stringify(c)); } catch (e) {} paintCount(); };
  // Відсіювати позиції, яких уже немає в каталозі, можна тільки після того,
  // як прийдуть дані з адмінки — інакше кошик чиститься об застарілий список.
  let cart = readCart();

  function addToCart(id, size, qty) {
    cart = readCart();                  // в іншій вкладці могли щось покласти чи прибрати
    const line = cart.find(l => l.id === id && l.size === size);
    if (line) line.qty += qty || 1; else cart.push({ id, size, qty: qty || 1 });
    writeCart(cart);
    const p = cartItem(id);
    if (p) gaEvent('add_to_cart', { currency: 'UAH', value: Math.round(priceOf(p, size) * (qty || 1)), items: [gaItem(p, size, qty)] });
  }
  const cartCount = () => cart.reduce((s, l) => s + l.qty, 0);
  const cartSum = () => cart.reduce((s, l) => { const p = cartItem(l.id); return s + (p ? priceOf(p, l.size) : 0) * l.qty; }, 0);
  function paintCount() { $$('.cartbtn b').forEach(b => { b.textContent = cartCount() || ''; }); }

  /* ---------- акція «1+1=3»: кожна третя річ у подарунок ----------
     Починається й закінчується сама за датами з бази (CFG.deal, platform.js).
     Безкоштовні — найдешевші речі кошика. Тут рахуємо, щоб одразу показати;
     у замовленні знижку рахує база (gift_split у db/gift-deal-justshop.sql) —
     правила мають збігатися, міняти разом. */
  const deal = () => { const d = CFG.deal, t = Date.now(); return d && t >= d.from && t < d.to ? d : null; };
  function giftOf(d, rows) {
    const units = rows.reduce((n, r) => n + r.qty, 0);
    let free = Math.floor(units / d.every);
    if (!free) return null;
    const full = rows.reduce((s, r) => s + r.price * r.qty, 0);
    const gifts = rows.map(() => 0);
    let sum = 0;
    rows.map((r, i) => i).sort((a, b) => rows[a].price - rows[b].price || a - b).forEach(i => {
      gifts[i] = Math.min(free, rows[i].qty);
      free -= gifts[i];
      sum += gifts[i] * rows[i].price;
    });
    // розкладаємо по речах у цілих гривнях; що не ділиться порівну — на користь покупця
    const k = rows.map(r => Math.floor(sum * r.price / full));
    const can = (r, i) => r.price - k[i] > 1;
    let rest = sum - rows.reduce((s, r, i) => s + k[i] * r.qty, 0), moved = true;
    while (rest > 0 && moved) {
      moved = false;
      rows.forEach((r, i) => { if (rest >= r.qty && can(r, i)) { k[i]++; rest -= r.qty; moved = true; } });
    }
    if (rest > 0) {
      let best = -1;
      rows.forEach((r, i) => { if (can(r, i) && (best < 0 || r.qty < rows[best].qty)) best = i; });
      if (best >= 0) k[best]++;
    }
    const discount = rows.reduce((s, r, i) => s + k[i] * r.qty, 0);
    return { code: d.code, gifts: gifts, discount: discount, full: full, total: full - discount };
  }
  const cartGift = () => {
    const d = deal();
    return d && cart.length ? giftOf(d, cart.map(l => { const p = cartItem(l.id); return { price: p ? priceOf(p, l.size) : 0, qty: l.qty }; })) : null;
  };
  // «З 24 до 31 грудня» (для плашки — «24–31 грудня») за Києвом, хоч би де був покупець
  function dealDays(d, short) {
    const day = (t, o) => new Date(t).toLocaleDateString('uk-UA', Object.assign({ timeZone: 'Europe/Kiev' }, o));
    const md = { day: 'numeric', month: 'long' }, a = day(d.from, md), b = day(d.to - 1, md);
    if (a === b) return short ? a : 'Лише ' + a;
    const same = a.split(' ')[1] === b.split(' ')[1], from = same ? a.split(' ')[0] : a;
    return short ? from + (same ? '–' : ' – ') + b : 'З ' + from + ' до ' + b;
  }
  const NTH = { 2: 'Друга', 3: 'Третя', 4: 'Четверта', 5: 'Пʼята' };
  const dealName = d => (NTH[d.every] || 'Кожна ' + d.every + '-та') + ' річ у подарунок';
  const things = n => n + NB + (n % 10 === 1 && n % 100 !== 11 ? 'річ' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? 'речі' : 'речей');

  // що дає акція при такому кошику — одне речення для кошика й для вікна «Додано»
  function dealSay(d) {
    const g = cartGift(), n = cartCount(), need = d.every - n % d.every;
    if (!g) return `Додайте ще ${things(need)}, і найдешевша в кошику буде безкоштовна.`;
    const names = cart.map((l, i) => { const p = cartItem(l.id); return g.gifts[i] && p ? p.name + (g.gifts[i] > 1 ? ' × ' + g.gifts[i] : '') : ''; }).filter(Boolean);
    return `У подарунок: ${esc(names.join(', '))}.${n % d.every ? ` Додайте ще ${things(need)}, і безкоштовними будуть ${Math.floor(n / d.every) + 1}.` : ''}`;
  }

  /* Поклали річ — одразу питаємо, куди далі: оформлювати чи дивитися ще.
     Раніше лише миготів напис, і людина не знала, що робити. */
  function addedBox(p, size) {
    const d = deal(), g = cartGift(), n = cartCount();
    const m = modal('md--cart', `
        <h2 class="ad__h">${icon('check')}Додано в кошик</h2>
        <div class="ad__i">
          ${p.img ? `<img src="${esc(p.img)}" alt="">` : ''}
          <p><b>${esc(p.name)}</b><span>${/^(one size|універсальний)$/i.test(size) ? '' : 'Розмір ' + esc(size) + ' · '}${money(priceOf(p, size))}</span></p>
        </div>
        ${d ? `<div class="dealc"><b>${esc(d.code)}</b><span>${dealSay(d)}</span></div>` : ''}
        <p class="ad__s"><span>У кошику ${things(n)}</span><b>${money(cartSum() - (g ? g.discount : 0))}</b></p>
        <a class="btn btn--wide" href="koshyk">Перейти до оформлення ${icon('arrow')}</a>
        <button class="btn btn--gh btn--wide" type="button" data-x>Продовжити покупки</button>`);
    $('.btn', m).focus({ preventScroll: true });
  }

  /* ---------- дрібне ---------- */
  function toast(text) {
    let t = $('#toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translate(-50%,14px);z-index:120;background:#0b0b0c;color:#fff;padding:13px 20px;font:500 11px/1 var(--mono);letter-spacing:.11em;text-transform:uppercase;opacity:0;transition:.25s;pointer-events:none';
      document.body.appendChild(t);
    }
    t.textContent = text;
    requestAnimationFrame(() => { t.style.opacity = '1'; t.style.transform = 'translate(-50%,0)'; });
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translate(-50%,14px)'; }, 2200);
  }

  const TAGS = { new: ['Нове', ''], hit: ['Хіт', 'tagi--acc'], last: ['Останній розмір', ''] };

  /* знижка помітна одразу */
  const off = p => (p.old > 0
    ? `<span class="plate__off">−${Math.round((1 - p.price / p.old) * 100)}%</span>`
    : '');

  function plate(p, opts) {
    const o = opts || {};
    // без фото плитка лишається просто однотонною — жодних силуетів
    const alt = esc(p.brand + ' ' + p.name);
    // кілька кадрів — кладемо їх у стрічку, щоб гортати вбік, як звично
    const inner = o.pics && o.pics.length > 1
      ? `<div class="track" id="track">${o.pics.map(u => `<img src="${esc(u)}" alt="${alt}">`).join('')}</div>`
      : p.img ? `<img src="${esc(p.img)}" alt="${alt}" loading="lazy">`
      /* Фото ще немає — плитка не порожня: бренд і чесне «фото згодом».
         Річ уже можна купити, а знімок додадуть в адмінці. */
      : `<span class="plate__none"><b>${esc(p.brand || 'Just shop')}</b><i>Фото згодом</i></span>`;
    const tag = o.tag === false ? ''
      : p.stock === false ? '<span class="tagi tagi--out">Під запит</span>'
        : outOfStock(p) ? '<span class="tagi tagi--out">Немає</span>'
          : TAGS[p.tag] ? `<span class="tagi ${TAGS[p.tag][1]}">${TAGS[p.tag][0]}</span>` : '';
    // на картці показуємо лише ті розміри, які справді є
    const szl = tracked(p) ? p.sizes.filter(s => avail(p, s) > 0) : p.sizes;
    const sz = o.sizes && szl.length
      ? `<div class="szrow">${szl.map(s => `<span>${esc(s)}</span>`).join('')}</div>` : '';
    // плитка з фото — біла й без фактури, порожня лишається сірою
    return `<div class="plate${p.img ? ' plate--ph' : ''}">
      ${inner}${o.meta === false ? '' : off(p)}${tag}${sz}
    </div>`;
  }

  /* Гарні адреси — готові сторінки для Google (.github/seo/build.mjs):
     товар — p/<номер>.html, розділ — c/<розділ>.html. Новий товар чи
     порожній розділ, для якого сторінку ще не зробили, ловить 404.html
     і веде на звичайну сторінку, тож посилання не ламається ніколи. */
  /* Адреса товару: номер + бренд і модель латиницею — p/1747-nike-dunk-low-gs-white-bordo/.
     Українські слова («Кросівки чоловічі») пропускаємо, транслітеруємо лише коли латиниці
     немає зовсім. ТАК САМО рахує slugOf у .github/seo/build.mjs — міняти лише разом. */
  const SLUG_TR = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ё: 'io', ы: 'y', э: 'e', ъ: '' };
  const slugOf = (brand, name) => {
    const words = (String(brand || '') + ' ' + String(name || '')).split(/[\s/]+/).filter(Boolean);
    const lat = words.filter(w => /[a-z0-9]/i.test(w) && !/[а-яёіїєґ]/i.test(w));
    const seen = new Set();
    const list = (lat.length ? lat : words).filter(w => { const k = w.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    let s = list.join('-').toLowerCase()
      .replace(/[а-яёіїєґ]/g, ch => SLUG_TR[ch] || '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (s.length > 60) s = s.slice(0, 60).replace(/-[^-]*$/, '');
    return s;
  };
  const prodUrl = p => {
    if (!p.itemId) return 'tovar?id=' + encodeURIComponent(p.id);
    const s = slugOf(p.brand, p.name);
    return 'p/' + p.itemId + (s ? '-' + s : '') + '/';
  };
  const catUrl = id => 'c/' + encodeURIComponent(id) + '/';

  function card(p) {
    return `<article class="card">
      <a href="${prodUrl(p)}" aria-label="${esc(p.brand + ' ' + p.name)}">${plate(p, { sizes: true })}</a>
      <div class="card__b">
        ${p.brand ? `<span class="card__brand">${esc(p.brand)}</span>` : ''}
        <h3 class="card__n"><a href="${prodUrl(p)}">${esc(p.name)}</a></h3>
        <p class="card__p">${p.old ? `<u>${p.from ? 'від ' : ''}${money(p.price)}</u><s>${money(p.old)}</s>` : (p.from ? 'від ' : '') + money(p.price)}</p>
      </div>
    </article>`;
  }

  /* ---------- шапка, біжучий рядок, підвал ---------- */
  // запасний набір фраз; справжній — з адмінки (текст ticker, кожна фраза з нового рядка)
  const TICKER = ['Оригінал з Європи', 'Знайдемо будь-яку річ', 'Самовивіз у Києві', 'Нова Пошта по Україні', 'Фото бірок до оплати', 'Офіційний партнер ФК «Тростянець» і ФК Rebel'];
  const DIAG = '<svg class="tick__d" viewBox="0 0 22 8" aria-hidden="true"><path d="M2 8 6 0M8 8 12 0M14 8 18 0" stroke="#ff3b14" stroke-width="1.4"/></svg>';

  function chrome() {
    const t = $('#tick');
    if (t) {
      const d = deal();
      // під час акції рядок червоний і лише про неї; фраз три, тож повторюємо, щоб вистачило на широкий екран
      const say = d ? ['Акція ' + d.code, dealName(d), dealDays(d)] : [];
      const list = d ? say.concat(say, say, say) : Array.isArray(CFG.ticker) && CFG.ticker.length ? CFG.ticker : TICKER;
      t.classList.toggle('tick--deal', !!d);
      const seq = `<div class="tick__seq">${list.map(s => `<span>${esc(s)}</span>${DIAG}`).join('')}</div>`;
      t.innerHTML = `<div class="tick__in">${seq}${seq}</div>`;
    }

    const h = $('#hdr');
    if (h) {
      const nav = [['katalog', 'Каталог'], ['dostavka', 'Доставка й оплата'], ['kontakty', 'Контакти']];
      /* Меню на телефоні накриває екран від верху до низу, тож хрестик
         шапки лишається під ним — кладемо власний усередину панелі. */
      h.className = 'hdr' + (document.body.dataset.hdr === 'dark' ? ' hdr--dark' : '');
      h.innerHTML = `<div class="hdr__in">
        <a class="logo" href="/">${CFG.logo
          ? `<img src="${esc(CFG.logo)}" alt="${esc(CFG.brand)}" onerror="this.parentNode.innerHTML='Just<i></i>Shop'">`
          : 'Just<i></i>Shop'}</a>
        <a class="trkbtn" href="posylka"${page === 'posylka' ? ' aria-current="page"' : ''}>${icon('box')}<span>Відстежити посилку</span></a>
        <div class="aud" role="group" aria-label="Розділ каталогу">
          ${AUD.map(([k, n]) => `<button type="button" data-aud="${k}" aria-pressed="${aud === k}">${n}</button>`).join('')}
        </div>
        <nav class="nav" id="nav">
          <button class="nav__x iconbtn" type="button" id="navX" aria-label="Закрити меню">${icon('close')}</button>
          ${nav.map(([u, n]) => `<a href="${u}"${page && u.indexOf(page) === 0 ? ' aria-current="page"' : ''}>${n}</a>`).join('')}
          <a class="nav__trk" href="posylka">Відстежити посилку</a>
        </nav>
        <div class="hdr__act">
          <button class="iconbtn" data-search aria-label="Пошук по каталогу">${icon('search')}</button>
          <a class="iconbtn cartbtn" href="koshyk" aria-label="Кошик">${icon('cart')}<b></b></a>
          <button class="iconbtn burger" id="burger" aria-label="Меню" aria-expanded="false">${icon('menu')}</button>
        </div>
      </div>`;
      $('.aud').addEventListener('click', e => {
        const b = e.target.closest('[data-aud]');
        if (b && b.dataset.aud !== aud) {
          setAud(b.dataset.aud, false);
          /* На головній і в каталозі (разом зі сторінками розділів) — лише
             перемальовуємо товари на місці: банер і все інше лишаються, сторінка
             нікуди не переходить (Ярослав, 09.12.2026). З інших сторінок (товар,
             кошик…) перемикач веде в каталог свого розділу. */
          if ((page === 'index' || page === 'katalog') && window.JS_REDRAW) window.JS_REDRAW();
          else location.href = 'katalog';
        }
      });
      $('#burger').addEventListener('click', e => {
        /* Натиск не пускаємо далі сторінці: нижче вона закриває меню, коли
           натиснули повз нього, а ми тут-таки міняємо іконку — і той елемент,
           на який натиснули, зникає. Сторінка вважала його чужим і зачиняла
           меню одразу після відкриття: на телефоні це виглядало як «кнопка
           спрацьовує не з першого разу». */
        e.stopPropagation();
        const on = $('#nav').classList.toggle('on');
        e.currentTarget.setAttribute('aria-expanded', String(on));
        e.currentTarget.innerHTML = icon(on ? 'close' : 'menu');
        /* Меню висить нерухомо, а сторінка під ним доїжджає за інерцією —
           і на телефоні це видно як змазаний, ніби подвоєний екран.
           Поки меню відкрите, сторінку не рухаємо. */
        document.body.classList.toggle('menu-on', on);
      });
      const navX = $('#navX');
      if (navX) navX.addEventListener('click', () => $('#burger').click());
      /* Натиск повз меню закриває його — так само, як хрестик */
      watch(document, 'click', e => {
        if (!document.body.classList.contains('menu-on')) return;
        if (e.target.closest('#nav') || e.target.closest('#burger')) return;
        $('#burger').click();
      });
    }

    const f = $('#ft');
    if (f) {
      f.className = 'ft';
      f.innerHTML = `<div class="wrap">
        <div class="ft__brand">
          ${CFG.logoLight ? `<img class="ft__logo" src="${esc(CFG.logoLight)}" alt="${esc(CFG.brand)}" onerror="this.remove()">` : ''}
          <span class="ft__rule"></span>
          <span class="ft__name">
            <span class="ft__word">Just<i>.</i>shop</span>
            <span class="ft__claim">${esc(CFG.claim)}</span>
          </span>
        </div>
        <div class="ft__cols">
          <div>
            <h4>${esc(CFG.claim)}</h4>
            <p style="max-width:34ch;color:var(--mut-dk);font-size:14.5px;line-height:1.55">${esc(HEAD.footer_text)}</p>
            <div class="ft__soc">
              <a href="${esc(CFG.ig)}" target="_blank" rel="noopener" aria-label="Instagram">${icon('ig')}</a>
              <a href="${esc(CFG.tiktok)}" target="_blank" rel="noopener" aria-label="TikTok">${icon('tiktok')}</a>
              <a href="${esc(CFG.tg)}" target="_blank" rel="noopener" aria-label="Telegram">${icon('tg')}</a>
            </div>
          </div>
          <div><h4>Каталог</h4><ul>${CATS.slice(0, 6).map(c => `<li><a href="${catUrl(c.id)}">${esc(c.name)}</a></li>`).join('')}</ul></div>
          <div><h4>Покупцям</h4><ul>
            <li><a href="dostavka">Доставка й оплата</a></li>
            <li><a href="dostavka#povernennia">Обмін і повернення</a></li>
            <li><a href="posylka">Відстежити посилку</a></li>
            <li><a href="kontakty">Контакти</a></li>
          </ul></div>
          <div><h4>Служба підтримки</h4><ul class="ft__con">
            <li><a href="tel:+${esc(String(CFG.phone).replace(/\D/g, ''))}">${icon('phone')}<span>${esc(CFG.phone)}</span></a></li>
            <li><a href="mailto:${esc(CFG.email)}">${icon('mail')}<span>${esc(CFG.email)}</span></a></li>
            <li><p>${icon('clock')}<span>${esc(CFG.hours)}</span></p></li>
            ${CFG.address ? `<li>${CFG.map
              ? `<a href="${esc(CFG.map)}" target="_blank" rel="noopener">${icon('pin')}<span>${esc(CFG.address)}</span></a>`
              : `<p>${icon('pin')}<span>${esc(CFG.address)}</span></p>`}</li>` : ''}
          </ul></div>
        </div>
        <div class="ft__legal">
          <nav class="ft__docs">
            <a href="oferta">Публічна оферта</a>
            <a href="polityka">Політика конфіденційності</a>
          </nav>
          <div class="ft__pay">
            <img src="img/pay/visa.svg" alt="Visa" width="40" height="24"><img src="img/pay/mastercard.svg" alt="Mastercard" width="40" height="24"><img src="img/pay/apple-pay.svg" alt="Apple Pay" width="40" height="24"><img src="img/pay/google-pay.svg" alt="Google Pay" width="40" height="24">
          </div>
        </div>
        <div class="ft__bot">
          <span>© ${new Date().getFullYear()} ${esc(CFG.brand)}</span>
          <span class="ft__seller">${esc(CFG.sellerName)} · РНОКПП ${esc(CFG.sellerCode)} · ${esc(CFG.sellerAddress)}</span>
        </div>
      </div>`;
    }

    support();
    paintCount();
    watch(document, 'click', e => {
      const s = e.target.closest('[data-search]');
      if (s) { e.preventDefault(); openSearch(); return; }
      const z = e.target.closest('[data-sizes]');
      if (z) { e.preventDefault(); openSizes(z.dataset.sizes, z.dataset.sex, z.dataset.brand); }
    });
  }

  /* ---------- кнопка «Підтримка» справа внизу (прохання Віталія, 08.12.2026) ----------
     На кожній сторінці: натиснув — маленьке меню, звідки одразу пишеш магазину:
     Telegram (особисті повідомлення), Instagram (Direct), дзвінок. Контакти — з
     адмінки («Контакти й підвал»): Telegram підтримки, Instagram, телефон.
     Головні кнопки («Додати в кошик», «Оформити») вона не закриває: щойно така
     кнопка опиняється під нею, «Підтримка» на цей час ховається. */
  const tgLink = v => {
    const s = String(v || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    return 'https://t.me/' + s.replace(/^@/, '').replace(/^t\.me\//i, '');
  };
  // Instagram: одразу в Direct (ig.me/m/…), а не на профіль
  const igDirect = v => {
    const m = String(v || '').match(/instagram\.com\/([A-Za-z0-9._]+)/i);
    return m ? 'https://ig.me/m/' + m[1] : String(v || '');
  };
  function support() {
    let box = $('#sup');
    const tg = tgLink(CFG.supportTg || CFG.tg), ig = igDirect(CFG.ig), tel = String(CFG.phone || '').replace(/\D/g, '');
    const rows = [
      tg && `<a class="sup__a" href="${esc(tg)}" target="_blank" rel="noopener">${icon('tg')}<span>Написати в Telegram</span></a>`,
      ig && `<a class="sup__a" href="${esc(ig)}" target="_blank" rel="noopener">${icon('ig')}<span>Написати в Instagram</span></a>`,
      tel && `<a class="sup__a" href="tel:+${tel}">${icon('phone')}<span>Подзвонити</span></a>`,
      // магазин у Києві — прийти приміряти; карта відкривається з маршрутом
      CFG.address && `<a class="sup__a" href="${esc(CFG.map || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(CFG.address))}" target="_blank" rel="noopener">${icon('pin')}<span>${esc(CFG.address)}</span></a>`
    ].filter(Boolean);
    if (!rows.length) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.className = 'sup'; box.id = 'sup'; document.body.appendChild(box); }
    const open = box.classList.contains('on');
    box.innerHTML = `
      <div class="sup__box" id="supBox" role="dialog" aria-label="Підтримка">
        <p class="sup__h">Підтримка</p>
        ${CFG.hours ? `<p class="sup__t">${esc(CFG.hours)}</p>` : ''}
        ${rows.join('')}
      </div>
      <button class="sup__btn" type="button" aria-expanded="${open}" aria-controls="supBox" aria-label="Підтримка">${icon('chat')}<span>Підтримка</span></button>`;
    const btn = $('.sup__btn', box);
    const set = on => { box.classList.toggle('on', on); btn.setAttribute('aria-expanded', String(on)); };
    btn.addEventListener('click', () => set(!box.classList.contains('on')));
    watch(document, 'click', e => { if (!e.target.closest('#sup')) set(false); });
    watch(document, 'keydown', e => { if (e.key === 'Escape') set(false); });
    // не закривати головні кнопки сторінки
    const keep = () => {
      const r = btn.getBoundingClientRect();
      const hit = $$('#pdp .btn, .co2__foot .btn, .co2__foot .agree').some(el => {
        const b = el.getBoundingClientRect();
        return b.width && b.right > r.left - 8 && b.left < r.right + 8 && b.bottom > r.top - 8 && b.top < r.bottom + 8;
      });
      box.classList.toggle('sup--away', hit && !box.classList.contains('on'));
    };
    // звичайний таймер, не кадри анімації: у вбудованих браузерах і фонових вкладках їх може не бути
    let kt = 0;
    watch(window, 'scroll', () => { if (!kt) kt = setTimeout(() => { kt = 0; keep(); }, 60); }, { passive: true });
    watch(window, 'resize', keep);
    keep();
  }

  /* Блоки «заголовок + абзац + список», з яких складені сторінки доставки
     та контактів. Малюються з масиву, тож в адмінці їх можна додавати. */
  function blocks(sel, list) {
    const el = $(sel);
    if (!el) return;
    el.innerHTML = (list || []).map(b => `<div>
      <h3>${esc(b.t)}</h3>
      ${b.d ? `<p>${esc(b.d)}</p>` : ''}
      ${b.link ? `<p style="margin-top:14px"><a class="lnk" href="${esc(b.link)}" target="_blank" rel="noopener">${esc(b.linkText || b.link)}${icon('arrow')}</a></p>` : ''}
      ${(b.list || []).length ? `<ul>${b.list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    </div>`).join('');
  }

  /* Заголовки й абзаци, підписані в розмітці через data-txt */
  function heads() {
    $$('[data-txt]').forEach(el => {
      const v = HEAD[el.dataset.txt];
      if (v != null && v !== '') el.innerHTML = v;
    });
    /* Реквізити продавця, пошта й телефон — з адмінки, тож оферта,
       політика й контакти завжди показують ті самі дані. */
    $$('[data-cfg]').forEach(el => {
      const k = el.dataset.cfg, v = CFG[k];
      if (v == null || v === '') return;
      el.textContent = typeof v === 'number' ? v.toLocaleString('uk-UA') : v;
      if (el.tagName === 'A' && k === 'email') el.href = 'mailto:' + v;
      if (el.tagName === 'A' && k === 'phone') el.href = 'tel:+' + String(v).replace(/\D/g, '');
    });
  }

  /* Документи пишуть в адмінці простим текстом: рядок із ## — заголовок,
     рядок з «- » — пункт списку, **жирний**, [підпис](посилання).
     Замість {{sellerName}} і сусідів підставляються реквізити продавця. */
  function docText(src) {
    const line = s => esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
    const out = [];
    let list = [];
    const flush = () => { if (list.length) { out.push('<ul>' + list.join('') + '</ul>'); list = []; } };
    String(src).split(/\r?\n/).forEach(raw => {
      const s = raw.trim();
      if (!s) { flush(); return; }
      if (s.indexOf('## ') === 0) { flush(); out.push('<h2>' + line(s.slice(3)) + '</h2>'); return; }
      if (s.indexOf('- ') === 0) { list.push('<li>' + line(s.slice(2)) + '</li>'); return; }
      flush();
      out.push('<p>' + line(s) + '</p>');
    });
    flush();
    return out.join('');
  }

  function doc(key) {
    const box = $('#doc'), src = HEAD[key];
    if (!box || !src) return;   // в адмінці порожньо — лишаємо текст зі сторінки
    box.innerHTML = docText(String(src).replace(/\{\{(\w+)\}\}/g,
      (m, k) => (CFG[k] == null || CFG[k] === '' ? m : String(CFG[k]))));
  }

  /* ---------- спільна модалка ---------- */
  let mdEsc = null;
  function closeModal() {
    const m = $('#md');
    if (!m) return;
    m.remove();
    document.body.style.overflow = '';
    if (mdEsc) document.removeEventListener('keydown', mdEsc);
    mdEsc = null;
  }
  function modal(cls, html) {
    closeModal();
    const m = document.createElement('div');
    m.className = 'md' + (cls ? ' ' + cls : '');
    m.id = 'md';
    m.innerHTML = `<div class="md__bg" data-x></div>
      <div class="md__box" role="dialog" aria-modal="true">
        <button class="iconbtn md__x" type="button" data-x aria-label="Закрити">${icon('close')}</button>
        ${html}
      </div>`;
    document.body.appendChild(m);
    document.body.style.overflow = 'hidden';
    m.addEventListener('click', e => { if (e.target.closest('[data-x]')) closeModal(); });
    mdEsc = e => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', mdEsc);
    return m;
  }

  /* ---------- пошук по каталогу ---------- */
  function openSearch() {
    const m = modal('md--top', `
      <div class="srch">
        <span class="srch__i">${icon('search')}</span>
        <label class="sr" for="sq">Пошук по каталогу</label>
        <input id="sq" type="text" autocomplete="off" spellcheck="false" placeholder="Модель, бренд або категорія">
      </div>
      <div class="srch__r" id="sres"></div>`);
    const inp = $('#sq', m), out = $('#sres', m);

    const draw = () => {
      const s = norm(inp.value);
      if (s.length < 2) {
        out.innerHTML = `<p class="srch__hint">Почніть вводити — покажемо, що є в наявності.</p>
          <div class="srch__tags">${CATS.slice(0, 6).map(c => `<a href="${catUrl(c.id)}">${esc(c.name)}</a>`).join('')}</div>`;
        return;
      }
      const list = SHOWN.filter(p => hit(p, s));
      if (!list.length) {
        out.innerHTML = `<p class="srch__hint">Нічого не знайшли. Напишіть нам <a href="${esc(CFG.tg)}" target="_blank" rel="noopener">у Telegram</a> — привеземо з Європи під запит.</p>`;
        return;
      }
      out.innerHTML = list.slice(0, 6).map(p => `<a class="srow" href="${prodUrl(p)}">
          ${plate(p, { meta: false, tag: false })}
          <span class="srow__b">${p.brand ? `<b>${esc(p.brand)}</b>` : ''}<span>${esc(p.name)}</span></span>
          <em>${p.from ? 'від ' : ''}${money(p.price)}</em>
        </a>`).join('')
        + `<a class="srch__all" href="katalog?q=${encodeURIComponent(inp.value.trim())}">Усі знахідки (${list.length}) ${icon('arrow')}</a>`;
    };

    let t = 0;
    inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 150); });
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const q = inp.value.trim();
      if (q) location.href = 'katalog?q=' + encodeURIComponent(q);
    });
    setTimeout(() => inp.focus(), 50);
    draw();
  }

  /* ---------- таблиця розмірів ---------- */
  const SIZE_BY_CAT = { vzuttia: 'shoe', shkarpetky: 'shoe', shtany: 'bottom', shorty: 'bottom' };
  const sizeKind = p => SIZE_BY_CAT[p.cat] || 'top';
  /* Взуття On і New Balance — за сіткою свого бренду (data.js, SHOE_BRANDS);
     решта, зокрема Jordan, — за сіткою Nike. Дитячі New Balance (GC…) — своя. */
  const shoeBrand = p => {
    const b = (p.brand || '').trim().toLowerCase();
    if (b === 'on') return 'on';
    if (b === 'new balance') return /^(GC|GS|PC|PS|IC|IV|YC|YV)/i.test(p.sku) || /дитяч/i.test(p.name) ? 'nbkids' : 'nb';
    return '';
  };
  // чия сітка: в On стать моделі видно з артикула (3M… — чоловіча, 3W… — жіноча)
  const sizeSex = p => (p.brand || '').trim().toLowerCase() === 'on' && /^3[MW]/i.test(p.sku)
    ? (/^3W/i.test(p.sku) ? 'w' : 'm')
    : (p.gender === 'w' ? 'w' : 'm');

  /* схема обмірів: силует зі sprite.js + власні стрілки */
  function arrowSvg(x1, y1, x2, y2) {
    const a = Math.atan2(y2 - y1, x2 - x1), h = 5, w = 3.2;
    const head = (x, y, dir) => {
      const b = a + (dir > 0 ? Math.PI : 0);
      const hx = x + Math.cos(b) * h, hy = y + Math.sin(b) * h;
      const px = -Math.sin(b) * w, py = Math.cos(b) * w;
      return `<path d="M${x} ${y}L${hx + px} ${hy + py}L${hx - px} ${hy - py}Z" fill="currentColor" stroke="none"/>`;
    };
    return `<path d="M${x1} ${y1}L${x2} ${y2}"/>${head(x1, y1, 1)}${head(x2, y2, -1)}`;
  }
  function tx(x, y, t, rot, anchor) {
    const r = rot ? ` transform="rotate(${rot} ${x} ${y})"` : '';
    return `<text x="${x}" y="${y}" text-anchor="${anchor || 'middle'}"${r}>${t}</text>`;
  }
  const DIAGRAMS = {
    // сітка Nike — обміри тіла: стрілки показують, де класти стрічку
    top: {
      g: 'hoodie', box: [66, 34, 3.6],
      marks: () => arrowSvg(91, 58, 214, 58) + tx(152, 50, 'ГРУДИ')
    },
    bottom: {
      g: 'pants', box: [88, 30, 3.7],
      marks: () => arrowSvg(149, 54, 212, 54) + tx(180, 46, 'ТАЛІЯ')
        + arrowSvg(146, 88, 215, 88) + tx(138, 91, 'СТЕГНА', 0, 'end')
    },
    shoe: {
      g: 'sneaker', box: [46, 46, 3.6],
      marks: () => arrowSvg(71, 196, 197, 196) + tx(134, 210, 'ДОВЖИНА СТОПИ')
    }
  };
  function diagram(kind) {
    const d = DIAGRAMS[kind];
    const [x, y, s] = d.box;
    return `<svg class="dg" viewBox="0 0 300 215" aria-hidden="true">
      <g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="currentColor" stroke-width="0.5" stroke-linecap="round" stroke-linejoin="round" class="dg__g">${GARMENT[d.g]}</g>
      <g class="dg__m" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">${d.marks()}</g>
    </svg>`;
  }

  /* блок «таблиця розмірів» — сітка Nike (data.js). g — стать товару:
     чоловіча й жіноча сітки різні, але перемкнути можна й самому.
     brand — взуття On чи New Balance показуємо за їхньою сіткою. */
  function sizeUI(root, kind, g, brand) {
    const order = ['top', 'bottom', 'shoe'];
    let cur = order.indexOf(kind) > -1 ? kind : 'top';
    let sex = g === 'w' ? 'w' : 'm';
    const B = SHOE_BRANDS[brand];
    const dec = v => String(v).replace('.', ',');
    const cell = v => (Array.isArray(v) ? v[0] + '–' + v[1] : dec(v));
    // у таблицях взуття стопа — завжди 4-та колонка, за нею й рахуємо
    const tableOf = k => (k === 'shoe' && B ? { name: 'Взуття', cols: B.cols, rows: B[sex], note: B.note } : SIZE_TABLES[sex][k]);

    const paint = () => {
      const t = tableOf(cur);
      const isShoe = cur === 'shoe';
      root.innerHTML = `
        <div class="szm">
          <aside class="szm__calc">
            <p class="mono">Не знаєте свій розмір</p>
            <h3 class="dsp h-sm">Порахуємо<br>за вас</h3>
            <div class="f"><label for="cV">${isShoe ? 'Довжина стопи, см' : esc(t.calc.label)}</label>
              <input id="cV" inputmode="decimal" placeholder="${isShoe ? '26,5' : t.calc.ph}"></div>
            <button class="btn btn--wide btn--sm" type="button" id="cGo">Порахувати</button>
            <p class="szm__res" id="cRes"></p>
          </aside>
          <div class="szm__main">
            <div class="szm__tabs">${order.map(k => `<button type="button" data-k="${k}"${k === cur ? ' aria-pressed="true"' : ''}>${esc(SIZE_TABLES[sex][k].name)}</button>`).join('')}</div>
            <div class="szm__tabs szm__sex">${[['m', 'Чоловіче'], ['w', 'Жіноче']].map(([k, n]) => `<button type="button" data-g="${k}"${k === sex ? ' aria-pressed="true"' : ''}>${n}</button>`).join('')}</div>
            <p class="szm__note">${esc(t.note || SIZE_NOTES[cur])}</p>
            ${diagram(cur)}
            <div class="tblwrap tblwrap--one">
              <table class="tbl">
                <thead><tr>${t.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
                <tbody>${t.rows.map(r => `<tr>${r.map(v => `<td>${cell(v)}</td>`).join('')}</tr>`).join('')}</tbody>
              </table>
            </div>
          </div>
        </div>`;

      $$('[data-k]', root).forEach(b => b.addEventListener('click', () => { cur = b.dataset.k; paint(); }));
      $$('[data-g]', root).forEach(b => b.addEventListener('click', () => { sex = b.dataset.g; paint(); }));
      const res = $('#cRes', root), inp = $('#cV', root);
      const say = (html, bad) => { res.innerHTML = html; res.className = 'szm__res' + (bad ? ' szm__res--bad' : ''); };
      // підсвітити знайдений рядок у таблиці
      const mark = rows => $$('tbody tr', root).forEach((tr, i) => tr.classList.toggle('is-on', rows.indexOf(t.rows[i]) > -1));
      const go = () => {
        const v = parseFloat(inp.value.replace(',', '.'));
        if (isShoe) {
          if (!(v > 18 && v < 36)) { mark([]); return say('Вкажіть довжину стопи, 20—35 см.', true); }
          // перший розмір, у який стопа вміщається; між розмірами Nike радить більший
          const row = t.rows.find(r => r[3] >= v - 0.05);
          if (!row) { mark([]); return say(`Стопа довша за найбільший розмір у сітці (EU ${dec(t.rows[t.rows.length - 1][0])}) — напишіть нам, підберемо.`, true); }
          mark([row]);
          // On довжини стопи не дає — там вона приблизна, а точне число — JP
          const about = /≈/.test(t.cols[3]) ? `приблизно до ${dec(row[3])} см (JP ${dec(row[4])})` : `до ${dec(row[3])} см`;
          return say(`Ваш розмір — <b>EU ${dec(row[0])}</b> (US ${dec(row[1])}). Стопа ${about}.`);
        }
        const c = t.calc.col, first = t.rows[0], last = t.rows[t.rows.length - 1];
        if (!(v >= 40 && v <= 200)) { mark([]); return say('Впишіть обхват у сантиметрах — і порахуємо.', true); }
        if (v < first[c][0]) { mark([first]); return say(`Менше за найменший розмір — беріть <b>${first[0]}</b>.`); }
        if (v > last[c][1]) { mark([last]); return say(`Більше за найбільший розмір у сітці (${last[0]}) — напишіть нам, підберемо.`, true); }
        const hit = t.rows.filter(r => v >= r[c][0] && v <= r[c][1]);
        mark(hit);
        if (hit.length > 1) return say(`Ви на межі: <b>${hit[0][0]}</b> сидітиме щільніше, <b>${hit[1][0]}</b> — вільніше.`);
        return say(`Ваш розмір — <b>${hit[0][0]}</b>.`);
      };
      $('#cGo', root).addEventListener('click', go);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    };
    paint();
  }

  function openSizes(kind, g, brand) {
    const m = modal('md--wide', '<div id="szmRoot"></div>');
    sizeUI($('#szmRoot', m), kind, g, brand);
  }

  function fieldBad(input, msg) {
    const f = input.closest('.f');
    f.classList.toggle('bad', !!msg);
    const p = $('.fmsg', f);
    if (p) p.textContent = msg || '';
    return !msg;
  }

  /* Відправлення замовлення.
     text — готовий людський текст (його ж кладемо в буфер обміну).
     data — те саме, але розібране на поля: саме з нього бот створює накладну,
     бо там лежать внутрішні коди міста й відділення з бази Нової Пошти. */
  function send(text, kind, data) {
    try {
      if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    } catch (e) {}
    if (CFG.orderWebhook) {
      fetch(CFG.orderWebhook, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, text, data: data || null, at: new Date().toISOString() })
      }).catch(() => {});
    }
  }

  /* ===========================================================
     ГОЛОВНА
     =========================================================== */
  /* Смуга фото за героєм. Кожна панель знімається сама, якщо файлу немає;
     коли не лишилось жодної — герой повертається до простого темного тла. */
  function heroPics() {
    const hero = $('.hero');
    if (!hero) return;
    // головна перемальовується (приїхали дані з адмінки) — стару смугу прибираємо, а не кладемо другу зверху
    hero.querySelectorAll('.hero__pics').forEach(n => n.remove());
    hero.classList.remove('hero--pics', 'hero--logo');
    if (CFG.heroLogo) { heroLogo(hero); return; }
    const list = (CFG.hero || []).filter(Boolean);
    if (!list.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'hero__pics';
    hero.prepend(wrap);
    hero.classList.add('hero--pics');

    // на телефоні видно одну панель, на планшеті дві — решту й не вантажимо,
    // бо display:none картинку не зупиняє, вона все одно качається
    const need = () => (innerWidth <= 560 ? 1 : innerWidth <= 900 ? 2 : list.length);
    let made = 0;
    const build = () => {
      const n = Math.min(need(), list.length);
      for (; made < n; made++) {
        const im = new Image();
        im.alt = '';
        im.setAttribute('aria-hidden', 'true');
        // слухач вішаємо до src, інакше 404 із localhost встигає спрацювати раніше
        im.addEventListener('error', () => {
          im.remove();
          if (!wrap.children.length) { wrap.remove(); hero.classList.remove('hero--pics'); }
        });
        im.src = list[made];
        wrap.appendChild(im);
      }
    };
    build();
    let rt = 0;
    watch(window, 'resize', () => { clearTimeout(rt); rt = setTimeout(build, 250); });
  }

  /* Логотип у банері: файл лишається оригінальним, у темну смугу його
     вводить мʼяке згасання по краях — інакше сіре тло логотипа стоїть
     у смузі помітним квадратом. */
  function heroLogo(hero) {
    const wrap = document.createElement('div');
    wrap.className = 'hero__pics hero__pics--logo';
    const im = new Image();
    im.alt = '';
    im.setAttribute('aria-hidden', 'true');
    im.addEventListener('error', () => { wrap.remove(); hero.classList.remove('hero--pics', 'hero--logo'); });
    im.src = CFG.heroLogo;
    wrap.appendChild(im);
    hero.prepend(wrap);
    hero.classList.add('hero--pics', 'hero--logo');
  }

  /* ---------- Святкове оформлення банера (перемикач в адмінці, текст xmas = "1") ----------
     Шапка Санти на «just» у логотипі й сніг, що падає. Сніг — лише в банері:
     малюється, тільки поки банер на екрані й вкладка відкрита (батарея телефона);
     хто вимкнув анімацію в системі, бачить нерухомі сніжинки. */
  function xmas() {
    const hero = $('.hero');
    if (!CFG.xmas || !hero) return;

    // шапка — поверх затемнення банера, прив'язана до логотипа у відсотках від його розміру
    const logo = $('.hero__pics--logo img', hero);
    if (logo) {
      const hat = new Image();
      hat.className = 'hero__hat';
      hat.alt = '';
      hat.setAttribute('aria-hidden', 'true');
      hat.src = 'img/xmas/hat.webp?v=2';
      hero.appendChild(hat);
      const place = () => {
        const L = logo.getBoundingClientRect(), H = hero.getBoundingClientRect();
        if (!L.width) return;
        // «just» починається на ~25% ширини й ~22% висоти логотипа; шапка сідає на «j»
        hat.style.width = (L.width * 0.38) + 'px';
        hat.style.left = (L.left - H.left + L.width * 0.165) + 'px';
        hat.style.top = (L.top - H.top + L.width * 0.025) + 'px';
        hat.style.opacity = getComputedStyle(logo).opacity < 1 ? '.92' : '1';
      };
      if (logo.complete) place(); else logo.addEventListener('load', place, { once: true });
      let rt = 0;
      watch(window, 'resize', () => { clearTimeout(rt); rt = setTimeout(place, 120); });
      held.push(() => hat.remove());
    }

    // сніг
    const cv = document.createElement('canvas');
    cv.className = 'hero__snow';
    cv.setAttribute('aria-hidden', 'true');
    hero.appendChild(cv);
    const ctx = cv.getContext('2d');
    if (!ctx) { cv.remove(); return; }
    // сніжинка-кристал: шість променів із двома гілочками, як на святковій картинці
    const crystal = size => {
      const c = document.createElement('canvas'), s = Math.ceil(size * 2) + 4;
      c.width = c.height = s;
      const x = c.getContext('2d');
      x.translate(s / 2, s / 2);
      x.strokeStyle = '#fff';
      x.lineCap = 'round';
      x.lineWidth = Math.max(1.1, size / 9);
      for (let i = 0; i < 6; i++) {
        x.beginPath();
        x.moveTo(0, 0); x.lineTo(0, -size);
        x.moveTo(0, -size * 0.55); x.lineTo(-size * 0.26, -size * 0.78);
        x.moveTo(0, -size * 0.55); x.lineTo(size * 0.26, -size * 0.78);
        x.moveTo(0, -size * 0.3); x.lineTo(-size * 0.18, -size * 0.45);
        x.moveTo(0, -size * 0.3); x.lineTo(size * 0.18, -size * 0.45);
        x.stroke();
        x.rotate(Math.PI / 3);
      }
      return c;
    };
    const sprites = [crystal(7), crystal(10), crystal(14)];
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, Hh = 0, dpr = 1, flakes = [];
    const rnd = (a, b) => a + Math.random() * (b - a);
    const make = (y) => {
      const big = Math.random() < 0.22;   // кожна п'ята — кристал, решта — пухнасті крапки
      return {
        x: rnd(0, W), y: y == null ? rnd(-Hh, 0) : y,
        r: big ? 0 : rnd(1.2, 3.4),
        sp: big ? sprites[(Math.random() * sprites.length) | 0] : null,
        a: big ? rnd(0.55, 0.9) : rnd(0.35, 0.85),
        vy: big ? rnd(14, 26) : rnd(18, 46),      // px за секунду
        sw: rnd(6, 22), ph: rnd(0, Math.PI * 2), fq: rnd(0.4, 1.1),
        rot: rnd(0, Math.PI), vr: rnd(-0.4, 0.4)
      };
    };
    const size = () => {
      const r = hero.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = r.width; Hh = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(70, Math.max(24, (W * Hh) / 9000)));
      flakes = Array.from({ length: n }, () => make(rnd(0, Hh)));
    };
    const paint = () => {
      // стираємо цілими пікселями полотна: при дробовій висоті банера відеокарта
      // не чистила останній рядок, і сніжинки лишали там білі рисочки
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const f of flakes) {
        const x = f.x + Math.sin(f.ph) * f.sw;
        ctx.globalAlpha = f.a;
        if (f.sp) {
          ctx.save(); ctx.translate(x, f.y); ctx.rotate(f.rot);
          ctx.drawImage(f.sp, -f.sp.width / 2, -f.sp.height / 2);
          ctx.restore();
        } else {
          ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = '#fff'; ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };
    let raf = 0, last = 0, onScreen = true;
    const frame = t => {
      raf = 0;
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0);
      last = t;
      for (const f of flakes) {
        f.y += f.vy * dt; f.ph += f.fq * dt; f.rot += f.vr * dt;
        if (f.y > Hh + 20) Object.assign(f, make(-20));
      }
      paint();
      run();
    };
    const run = () => {
      if (still || raf || !onScreen || document.hidden) { last = 0; return; }
      raf = requestAnimationFrame(frame);
    };
    size(); paint(); run();
    let st = 0;
    watch(window, 'resize', () => { clearTimeout(st); st = setTimeout(() => { size(); paint(); }, 150); });
    watch(document, 'visibilitychange', run);
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => { onScreen = es[0].isIntersecting; run(); });
      io.observe(hero);
      held.push(() => io.disconnect());
    }
    held.push(() => { if (raf) cancelAnimationFrame(raf); cv.remove(); });
  }

  function home() {
    heroPics();
    xmas();
    /* рядок із пропуском */
    const inp = $('#wish'), ghost = $('#wishGhost'), fill = $('#fill');
    const h1 = fill.parentElement;
    const word = h1.firstElementChild;
    const go = $('#wishGo'), cur = $('.fill__cur', fill);
    const wOf = el => (el ? el.getBoundingClientRect().width + (parseFloat(getComputedStyle(el).marginLeft) || 0) : 0);
    const widthOf = t => { ghost.textContent = t || ''; return ghost.offsetWidth; };

    // Скільки місця лишається самому полю в поточному кеглі.
    const room = () => {
      const cs = getComputedStyle(h1);
      const wrapped = cs.flexWrap !== 'nowrap';   // на телефоні поле займає окремий рядок
      const box = wrapped ? fill.clientWidth : h1.clientWidth - word.offsetWidth - (parseFloat(cs.columnGap) || 0);
      return Math.max(60, box - wOf(go) - wOf(cur) - 8);
    };

    // Ширина поля тягнеться за текстом. Кегль тут не чіпаємо — він спільний
    // для всього рядка, тому «Пошук» і набраний текст завжди однакові.
    const grow = () => {
      if (h1.clientWidth < 100) return true;
      const w = widthOf(inp.value || inp.placeholder || '');
      const r = room();
      inp.style.width = Math.min(w + 10, r) + 'px';
      fill.classList.toggle('is-typed', !!inp.value);
      return w + 10 <= r;                        // чи вмістилось
    };

    // Кегль підбирається на ВЕСЬ рядок одразу — щоб найдовша підказка
    // дописалась до кінця й нічого не обрізалось. Рахуємо раз: на старті,
    // при зміні розміру вікна та коли долетить Archivo.
    const relayout = () => {
      if (h1.clientWidth < 100) return;
      h1.style.fontSize = '';                    // спершу назад на базовий кегль
      const cs = getComputedStyle(h1);
      const base = parseFloat(cs.fontSize);
      const wrapped = cs.flexWrap !== 'nowrap';
      const gap = parseFloat(cs.columnGap) || 0;
      const lead = wrapped ? 0 : word.offsetWidth + gap;   // слово «Пошук» у тому ж рядку
      let longest = 0;
      WISHES.concat(inp.value ? [inp.value] : []).forEach(t => { longest = Math.max(longest, widthOf(t)); });
      const avail = (wrapped ? fill.clientWidth : h1.clientWidth) - wOf(go) - wOf(cur) - 14;
      const need = lead + longest;
      const size = need > avail ? Math.max(base * 0.3, base * avail / need) : base;
      h1.style.fontSize = size.toFixed(1) + 'px';
      grow();
    };

    watch(window, 'resize', relayout);
    // до завантаження Archivo заміри йдуть запасним шрифтом, а він вужчий
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
    const match = q => {
      const s = norm(q);
      if (s.length < 2) return [];
      return SHOWN.filter(p => hit(p, s));
    };
    inp.addEventListener('input', () => { if (!grow()) relayout(); });
    $('#wishGo').addEventListener('click', () => {
      const q = inp.value.trim();
      if (!q) { inp.focus(); return; }
      location.href = 'katalog?q=' + encodeURIComponent(q);
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#wishGo').click(); } });
    /* Чіпи під полем — той самий список, що в адмінці «Що шукають».
       Раніше вони були вписані в сторінку, і прибрати їх з адмінки не
       виходило. Порожній список — рядка чіпів немає. */
    const chips = $('#chips');
    if (chips) {
      chips.innerHTML = WISHES.map(w => `<button class="chip" type="button" data-q="${esc(w)}">${esc(w)}</button>`).join('');
      chips.hidden = !WISHES.length;
      chips.onclick = e => {
        const c = e.target.closest('[data-q]');
        if (!c) return;
        inp.value = c.dataset.q; grow(); inp.focus();
      };
    }
    relayout();

    /* друкарська машинка в підказці поля, поки порожньо */
    let ti = 0, tc = 0, hold = 0, paused = false;
    inp.addEventListener('focus', () => { paused = true; inp.placeholder = ''; });
    inp.addEventListener('blur', () => { paused = false; });
    watchTick(() => {
      if (paused || inp.value) return;
      const w = WISHES[ti % WISHES.length];
      if (hold > 0) { hold--; if (!hold) { tc = 0; ti++; } grow(); return; }
      tc++;
      inp.placeholder = w.slice(0, tc);
      grow();
      if (tc >= w.length) hold = 18;
    }, 95);

    /* стрічка категорій. «Розпродаж» — перший великий банер під нею (Віталій, 16.12.2026),
       тож тут його немає. Лишається там, де банера не видно: на телефоні (rail--bn у стилях)
       і коли великі банери вимкнули в адмінці. Немає жодної знижки — немає ніде.
       Так само «Взуття» й «Аксесуари»: ті самі товари, що на банері, — rail__dup (17.12.2026).
       Самі товари лишаються й у своїх розділах. */
    const saleN = SHOWN.filter(p => p.old > 0).length;
    $('#rail').classList.toggle('rail--bn', CFG.groupsOn !== false);
    $('#rail').innerHTML = (saleN
      ? `<a class="rail__sale" href="katalog?sale=1" data-pick="sale:1">${icon('tag')}<em>${esc(HEAD.sale_title || 'Розпродаж')}</em><i>${saleN}</i></a>`
      : '') + CATS.map(c => {
      const n = SHOWN.filter(p => p.cat === c.id).length;
      const dup = GROUPS.some(g => g.cats.length === 1 && g.cats[0] === c.id);
      return `<a${dup ? ' class="rail__dup"' : ''} href="${catUrl(c.id)}" data-pick="cat:${esc(c.id)}">${icon(c.icon)}<em>${esc(c.name)}</em><i>${n}</i></a>`;
    }).join('');

    banners();
    $('#rail').onclick = pickClick;
    if ($('#bn')) $('#bn').onclick = pickClick;

    /* увесь каталог просто на головній, з тими самими фільтрами */
    shop('#shop');

    /* клуби */
    $('#clubs').innerHTML = CLUBS.map(c => `<div class="club">
      <span class="crest">${esc(c.m)}</span>
      <span><b>${esc(c.n)}</b><span>${esc(c.d)}</span></span></div>`).join('');
    // прибрали всі клуби в адмінці — блок зникає разом із заголовком
    $('#clubs').closest('section').hidden = !CLUBS.length;


    /* питання */
    $('#faq').innerHTML = FAQ.map(f => `<details><summary>${esc(f.q)}${icon('chev')}</summary><p>${esc(f.a)}</p></details>`).join('');
    $('#faq').closest('section').hidden = !FAQ.length;

  }

  /* ===========================================================
     БАНЕРИ НА ГОЛОВНІЙ: великі (розпродаж, взуття, одяг, аксесуари) і стрічка
     взуття за призначенням. Порожній розділ не показуємо. Без фото банер
     білий; фото додають в адмінці («Банери на головній»).
     =========================================================== */
  const models = n => {
    const d = n % 10, h = n % 100;
    return n + NB + (d === 1 && h !== 11 ? 'модель' : d > 1 && d < 5 && (h < 12 || h > 14) ? 'моделі' : 'моделей');
  };
  // без фото (чи воно не завантажилось) — чорне тло з димом і логотип; i — щоб дим у сусідів був різний
  const banner = (b, kind, n, i, copy) => `<a class="bn${b.img ? ' bn--pic' : ''}${kind === 'sale' ? ' bn--sale' : ''}" href="${kind === 'sale' ? 'katalog?sale=1' : catUrl(b.id)}" data-pick="${kind === 'sale' ? 'sale:1' : kind + ':' + esc(b.id)}"${copy ? ' tabindex="-1" aria-hidden="true"' : ''} draggable="false">
      ${b.img ? `<img class="bn__pic" src="${esc(b.img)}" alt="" loading="lazy" draggable="false" onerror="this.parentNode.classList.remove('bn--pic');this.remove()">` : ''}
      <span class="bn__bg" style="background-image:url(img/banners/dym-${kind === 'grp' ? 'w' + (i % 3 + 1) : i % 6 + 1}.webp)"></span>
      <img class="bn__logo" src="img/banners/logo.webp" width="420" height="420" alt="" draggable="false">
      <span class="bn__go">${icon('arrow')}</span>
      <span class="bn__t"><b>${esc(b.name).replace(/\S+-\S+/g, m => `<span class="nb">${m}</span>`)}</b><small>${models(n)}</small></span></a>`;
  /* Натиснули банер чи розділ на головній — нікуди не переходимо: каталог нижче
     показує саме ці товари, а сторінка сама з'їжджає до нього (Віталій, 16.12.2026).
     Посилання лишаються справжніми: відкрити в новій вкладці чи пройтись Google —
     поведе на сторінку розділу. pick дає каталог — див. shop(). */
  let pick = null;
  function pickClick(e) {
    const a = e.target.closest('[data-pick]');
    if (!a || !pick || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const [k, v] = a.dataset.pick.split(':');
    // банер лише блимає рамкою: клацнув — і вона зникла; що вибрано, видно над товарами
    if (a.classList.contains('bn')) {
      a.classList.add('is-on');
      setTimeout(() => a.classList.remove('is-on'), 350);
      a.blur();
    }
    pick(k === 'all' ? {} : k === 'sale' ? { sale: true } : { [k]: [v] });
  }
  /* Вибраний банер стрічки. Натиснули — стрічка завмирає: людина подивилась товари,
     повернулась угору, і банер там, де вона його натиснула. Постояла 2 секунди на
     очах — пливе далі (Ярослав, 16.12.2026). bnResume — коли їй рушати. */
  let bnHold = '', bnResume = 0;
  const HOLD = 2000;
  function holdStrip(id) {
    if (id === bnHold) return;
    bnHold = id;
    bnResume = id ? performance.now() + HOLD : 0;
    const run = $('#bnRun');
    if (!id || !run || !run.clientWidth) return;
    // видно хоча б на дві третини — не рухаємо; інакше (зайшли за посиланням, «Назад» з товару) — на середину
    const box = run.getBoundingClientRect();
    const all = $$('[data-pick]', run).filter(a => a.dataset.pick === 'sport:' + id).map(a => a.getBoundingClientRect());
    if (!all.length || all.some(a => Math.min(a.right, box.right) - Math.max(a.left, box.left) > a.width * 0.66)) return;
    const mid = box.left + box.width / 2, off = a => a.left + a.width / 2 - mid;
    run.scrollLeft += off(all.reduce((x, y) => (Math.abs(off(y)) < Math.abs(off(x)) ? y : x)));
  }
  /* Банер акції — під великими банерами (на телефоні їх немає, тож одразу під
     рядком розділів). Речі на картках справжні, з наявних: ці три, а як їх
     розкупили чи обрано інший розділ — взуття, одяг і аксесуар із вітрини. */
  const DEAL_PICS = [1981, 2078, 1969];
  function dealBanner(d) {
    const box = $('#bnDeal');
    if (!box) return;
    box.hidden = !d;
    if (!d) { box.innerHTML = ''; return; }
    const ok = p => p.img && p.price > 0 && p.stock !== false && !outOfStock(p);
    const own = DEAL_PICS.map(n => SHOWN.find(p => p.itemId === n && ok(p)));
    const three = ['vzuttia', 'odiah', 'aksesuary'].map((g, i) => own[i] || SHOWN.find(p => ok(p) && groupOf(p.cat) === g)).filter(Boolean);
    const list = three.length === 3 && d.every === 3 ? three.sort((a, b) => b.price - a.price) : [];
    const n = d.code.lastIndexOf('=') + 1;
    box.innerHTML = `<a class="deal" href="katalog" data-pick="all:1" draggable="false">
      <span class="deal__n">${n ? esc(d.code.slice(0, n)) + '<i>' + esc(d.code.slice(n)) + '</i>' : esc(d.code)}</span>
      <span class="deal__t"><b>${esc(dealName(d)).replace(/ (?=\S+$)/, '&nbsp;')}</b><strong>${esc(dealDays(d, true))}</strong><small>Беріть будь-які ${d.every === 3 ? 'три' : things(d.every)}, найдешевша безкоштовна.</small><em>Обрати речі</em></span>
      ${list.length ? `<span class="deal__g" aria-hidden="true">${list.map((p, i) => `<span class="deal__c"><img src="${esc(p.img)}" alt="" draggable="false"><span>${i === 2 ? `<s>${money(p.price)}</s>` : money(p.price)}</span>${i === 2 ? '<span class="deal__z">0<u>грн</u></span>' : ''}</span>`).join('')}</span>` : ''}
      <em class="deal__m">Обрати речі</em></a>`;
    // фото не відкрилось — показуємо банер без карток, а не з діркою
    $$('img', box).forEach(im => { im.onerror = () => { const g = $('.deal__g', box); if (g) g.remove(); }; });
  }
  let bnPos = 0;              // місце стрічки — щоб після оновлення даних вона не стрибала на початок

  function banners() {
    const box = $('#bn');
    if (!box) return;
    const groups = CFG.groupsOn === false ? [] : GROUPS
      .map(g => [g, SHOWN.filter(p => groupOf(p.cat) === g.id).length]).filter(x => x[1]);
    const sports = CFG.sportsOn === false ? [] : SPORTS
      .map(s => [s, SHOWN.filter(p => sportsOf(p).includes(s.id)).length]).filter(x => x[1]);
    const saleN = CFG.groupsOn === false ? 0 : SHOWN.filter(p => p.old > 0).length;
    $('#bnGroups').innerHTML = (saleN ? banner({ img: SALE.img, name: SALE.name || HEAD.sale_title || 'Розпродаж' }, 'sale', saleN, 3) : '')
      + groups.map(([g, n], i) => banner(g, 'grp', n, i)).join('');
    $('#bnTop').hidden = !groups.length && !saleN;
    $('#bnSports').hidden = !sports.length;
    const d = deal();
    dealBanner(d);
    box.hidden = !groups.length && !saleN && !sports.length && !d;
    if (sports.length) runner($('#bnRun'), copy => sports.map(([s, n], i) => banner(s, 'sport', n, i, copy)).join(''));
  }

  /* Стрічка сама повільно пливе по колу. Зупиняється, поки на ній мишка чи
     палець; її можна гортати — пальцем, коліщатком, мишкою або стрілками.
     Це звичайна прокрутка, а не підміна: на телефоні відчувається як рідна.
     Коло — з кількох копій набору: дійшли до кінця копії — непомітно
     повертаємось на такий самий кадр. */
  function runner(run, html) {
    run.innerHTML = `<div class="bnset">${html(false)}</div>`;
    const one = run.firstElementChild;
    const gap = () => parseFloat(getComputedStyle(run).columnGap) || 0;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let step = 0;
    const fill = () => {
      step = one.offsetWidth + gap();
      if (!one.offsetWidth) return;
      const need = Math.ceil(run.clientWidth / step) + 2;
      while (run.children.length < need) {
        const c = document.createElement('div');
        c.className = 'bnset';
        c.innerHTML = html(true);
        run.appendChild(c);
      }
    };
    fill();
    const wrap = () => {
      if (!step) return;
      if (run.scrollLeft >= step * 2) run.scrollLeft -= step;
      else if (run.scrollLeft < 1) run.scrollLeft += step;
    };
    // перший банер стає рівно під заголовком, а не впритул до краю екрана
    const h = $('#bnSports h2');
    run.scrollLeft = bnPos || step - (h ? Math.max(0, h.getBoundingClientRect().left) : 0);
    wrap();

    let over = false, until = 0, pos = run.scrollLeft, last = 0, raf = 0, seen = true;
    const pause = ms => { until = Math.max(until, performance.now() + ms); };
    const tick = t => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(64, t - last); last = t;
      bnPos = run.scrollLeft;
      if (over || !seen || still || t < until || t < bnResume) { pos = run.scrollLeft; return; }
      if (Math.abs(run.scrollLeft - pos) > 2) pos = run.scrollLeft;   // людина щойно гортала
      pos += dt * 0.032;                                               // 32 пікселі за секунду
      if (pos >= step * 2) pos -= step;
      run.scrollLeft = pos;
    };
    raf = requestAnimationFrame(tick);
    held.push(() => cancelAnimationFrame(raf));
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(e => {
        seen = e[e.length - 1].isIntersecting;
        // поки людина внизу біля товарів — стоїмо; повернулась — відлік починається тоді
        if (bnHold) bnResume = seen ? performance.now() + HOLD : Infinity;
      });
      io.observe(run);
      held.push(() => io.disconnect());
    }
    watch(run, 'pointerenter', e => { if (e.pointerType === 'mouse') over = true; });
    watch(run, 'pointerleave', () => { over = false; });
    watch(run, 'focusin', () => pause(6000));
    watch(run, 'touchstart', () => pause(60000), { passive: true });
    const lift = () => { until = performance.now() + 2500; };
    watch(run, 'touchend', lift, { passive: true });
    watch(run, 'touchcancel', lift, { passive: true });
    // догортали пальцем чи коліщатком до краю кола — повертаємось на такий самий кадр
    let idle = 0;
    watch(run, 'scroll', () => { clearTimeout(idle); idle = setTimeout(() => { if (!drag) wrap(); }, 140); }, { passive: true });
    watch(window, 'resize', () => { fill(); wrap(); });

    /* мишкою можна тягнути; потягнули — посилання не відкриваємо */
    let drag = null, moved = false;
    watch(run, 'pointerdown', e => {
      moved = false;
      if (e.pointerType !== 'mouse' || e.button) return;
      wrap();
      drag = { x: e.clientX, at: run.scrollLeft };
    });
    watch(window, 'pointermove', e => {
      if (!drag) return;
      const d = e.clientX - drag.x;
      if (Math.abs(d) > 5) { moved = true; run.classList.add('is-drag'); }
      if (moved) run.scrollLeft = drag.at - d;
    });
    watch(window, 'pointerup', () => { if (!drag) return; drag = null; run.classList.remove('is-drag'); wrap(); });
    watch(run, 'click', e => { if (moved) { e.preventDefault(); moved = false; } }, true);
    $$('[data-bn]').forEach(b => {
      b.onclick = () => {
        pause(5000);
        const w = (one.firstElementChild ? one.firstElementChild.offsetWidth : 240) + gap();
        run.scrollBy({ left: Number(b.dataset.bn) * w * (innerWidth > 900 ? 2 : 1), behavior: still ? 'auto' : 'smooth' });
      };
    });
  }

  /* ===========================================================
     КАТАЛОГ
     =========================================================== */
  /* ===========================================================
     КАТАЛОГ. Панель керування + фільтри у висувній шухляді.
     Той самий блок монтується і на головній, і на katalog
     =========================================================== */
  /* Скільки карток каталогу вже намальовано. Каталог перемальовується, коли
     приїжджають свіжі дані, — і без цього скидався на першу порцію, а
     людина, що вже гортала, падала в підвал сторінки. */
  let catShown = 0;

  function shop(sel) {
    const root = $(sel);
    if (!root) return;

    /* Усі фільтри — в адресі сторінки: після «Оновити» чи «Назад» лишаються
       ті самі, і посиланням можна поділитися вже з фільтрами. */
    const fromUrl = () => {
      const url = new URL(location.href);
      const param = k => (url.searchParams.get(k) || '').split(',').filter(Boolean);
      const sortIn = url.searchParams.get('sort');
      const own = k => (url.searchParams.has(k) ? param(k) : (document.body.dataset[k] ? [document.body.dataset[k]] : []));
      const r = {
        q: url.searchParams.get('q') || '',
        // розділ — з адреси, а на готовій сторінці розділу (c/vzuttia/) — з неї самої
        cat: own('cat'),
        sport: own('sport'),      // взуття за призначенням: c/bihovi-krosivky/
        grp: own('grp'),          // великий банер з кількох розділів: c/odiah/
        brand: param('brand'), size: param('size'),
        min: (url.searchParams.get('min') || '').replace(/\D/g, ''),
        max: (url.searchParams.get('max') || '').replace(/\D/g, ''),
        // «Розпродаж» — лише товари зі знижкою; без іншого сортування — спершу найбільша знижка
        sale: url.searchParams.get('sale') === '1',
        sort: ['asc', 'desc', 'sale'].indexOf(sortIn) > -1 ? sortIn : (url.searchParams.get('sale') === '1' ? 'sale' : 'pop'),
        view: url.searchParams.get('view') === 'list' ? 'list' : 'grid'
      };
      /* Сторінки розділу ще немає (щойно додали в адмінці) — 404.html веде на
         katalog?cat=<код>, не знаючи, що це за розділ. Розкладаємо тут. */
      r.cat = r.cat.filter(id => {
        if (CATS.some(c => c.id === id)) return true;
        if (SPORTS.some(s => s.id === id)) { r.sport.push(id); return false; }
        if (GROUPS.some(g => g.id === id)) { r.grp.push(id); return false; }
        return true;
      });
      return r;
    };
    const st = fromUrl();
    const BRANDS = Array.from(new Set(SHOWN.map(p => p.brand).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'uk'));
    /* Взуттєві 44 упереміш з одяговими L читаються як каша, тому розміри
       стоять групами. Порожні групи не виводяться. */
    const SIZES = Array.from(new Set(SHOWN.flatMap(p => p.sizes))).sort(szCmp);
    const szBlocks = SZ_GROUPS.map(([label], gi) => {
      const list = SIZES.filter(s => szGroup(s) === gi);
      if (!list.length) return '';
      return `<div class="szgrp"><h4>${esc(label)}</h4><div class="szpick">`
        + list.map(s => `<button type="button" data-sz="${esc(s)}" aria-pressed="${st.size.includes(s)}">${esc(s)}</button>`).join('')
        + '</div></div>';
    }).join('');

    root.innerHTML = `
      <div class="cattabs" id="catTabs" role="group" aria-label="Розділ каталогу"></div>
      <div class="catsz" id="catSz" hidden><span>Розмір</span><div class="catsz__l" id="catSzL"></div></div>
      <div class="catbar">
        <button class="btn btn--sm btn--gh" type="button" id="fltToggle" aria-expanded="false">${icon('filter')}Фільтри<b id="fltN"></b></button>
        <span class="mono" id="cnt"></span>
        <div class="catbar__r">
          <input class="catq" id="catQ" placeholder="Пошук за назвою" aria-label="Пошук за назвою">
          <span class="selwrap">
            <select class="sel" id="sort" aria-label="Сортування">
              <option value="pop">Спершу популярні</option>
              <option value="asc">Дешевші спершу</option>
              <option value="desc">Дорожчі спершу</option>
              <option value="sale">Найбільша знижка</option>
            </select>${icon('chev')}
          </span>
          <button class="iconbtn" type="button" id="viewToggle" aria-label="Показати списком">${icon('rows')}</button>
        </div>
      </div>
      <div class="act" id="act"></div>
      <div class="grid" id="grid"></div>
      <div class="more" id="more" hidden>
        <button class="btn btn--gh" type="button" id="moreBtn">Показати ще</button>
      </div>
      <div class="empty" id="none" hidden>
        <p class="dsp h-md" id="noneH">Під ці умови нічого немає</p>
        <p id="noneT">Приберіть частину фільтрів — або замовте пошук: дістанемо потрібну модель з європейських магазинів.</p>
        <button class="btn" type="button" id="nonewish">Скинути фільтри</button>
        <button class="btn" type="button" id="noneAgain" hidden>Оновити сторінку</button>
      </div>

      <div class="drw" id="drw">
        <div class="drw__bg" data-drwx></div>
        <aside class="drw__box" role="dialog" aria-modal="true" aria-label="Фільтри">
          <div class="drw__top">
            <p class="dsp h-sm">Фільтри</p>
            <button class="iconbtn" type="button" data-drwx aria-label="Закрити">${icon('close')}</button>
          </div>
          <div class="drw__body flt" id="flt">
            <div class="flt__g"><h3>Знижки</h3><div class="fltlist">
              <label><input type="checkbox" id="fltSale"${st.sale ? ' checked' : ''}>Лише зі знижкою<i>${SHOWN.filter(p => p.old > 0).length}</i></label></div>
            </div>
            <div class="flt__g"><h3>Категорія</h3><div class="fltlist">
              ${CATS.map(c => `<label><input type="checkbox" data-k="cat" value="${c.id}"${st.cat.includes(c.id) ? ' checked' : ''}>${esc(c.name)}<i>${SHOWN.filter(p => p.cat === c.id).length}</i></label>`).join('')}</div>
            </div>
            ${SPORTS.some(s => SHOWN.some(p => sportsOf(p).includes(s.id))) ? `<div class="flt__g"><h3>Взуття: призначення</h3><div class="fltlist">
              ${SPORTS.map(s => [s, SHOWN.filter(p => sportsOf(p).includes(s.id)).length]).filter(x => x[1]).map(([s, n]) => `<label><input type="checkbox" data-k="sport" value="${esc(s.id)}"${st.sport.includes(s.id) ? ' checked' : ''}>${esc(s.name)}<i>${n}</i></label>`).join('')}</div>
            </div>` : ''}
            <div class="flt__g"><h3>Бренд</h3><div class="fltlist">
              ${BRANDS.map(b => `<label><input type="checkbox" data-k="brand" value="${esc(b)}"${st.brand.includes(b) ? ' checked' : ''}>${esc(b)}<i>${SHOWN.filter(p => p.brand === b).length}</i></label>`).join('')}</div>
            </div>
            <div class="flt__g"><h3>Розмір</h3>
              ${szBlocks}
            </div>
            <div class="flt__g"><h3>Ціна, грн</h3>
              <div class="prng"><input id="pMin" inputmode="numeric" placeholder="від" value="${st.min}"><span>—</span><input id="pMax" inputmode="numeric" placeholder="до" value="${st.max}"></div>
            </div>
          </div>
          <div class="drw__foot">
            <button class="btn btn--gh btn--sm" type="button" id="fltReset">Скинути</button>
            <button class="btn btn--sm" type="button" data-drwx id="fltShow">Показати</button>
          </div>
        </aside>
      </div>`;

    const q = $('#catQ');
    q.value = st.q;
    $('#sort').value = st.sort;
    if (st.view === 'list') {
      $('#viewToggle').innerHTML = icon('grid');
      $('#viewToggle').setAttribute('aria-label', 'Показати сіткою');
    }

    /* ---- шухляда ---- */
    const drw = $('#drw');
    const openDrw = () => {
      drw.classList.add('on');
      document.body.style.overflow = 'hidden';
      $('#fltToggle').setAttribute('aria-expanded', 'true');
    };
    const closeDrw = () => {
      drw.classList.remove('on');
      document.body.style.overflow = '';
      $('#fltToggle').setAttribute('aria-expanded', 'false');
    };
    $('#fltToggle').addEventListener('click', openDrw);
    drw.addEventListener('click', e => { if (e.target.closest('[data-drwx]')) closeDrw(); });
    watch(document, 'keydown', e => { if (e.key === 'Escape' && drw.classList.contains('on')) closeDrw(); });

    /* Каталог може бути на сотні позицій, тому малюємо порціями:
       перша порція одразу, решта — коли низ списку зʼявляється на екрані.
       Кнопка лишається як запасний шлях, якщо стеження не спрацює. */
    const STEP = 36;
    let found = [];
    let shown = 0;

    // count — скільки намалювати за раз (після перемальовки — стільки, скільки вже було)
    function draw(reset, count) {
      const g = $('#grid'), more = $('#more');
      if (reset) { g.innerHTML = ''; shown = 0; }
      const next = found.slice(shown, shown + (count || STEP));
      if (next.length) g.insertAdjacentHTML('beforeend', next.map(card).join(''));
      shown += next.length;
      catShown = shown;
      more.hidden = shown >= found.length;
    }
    // для повернення на місце після «Оновити»: домалювати ще порцію, якщо є що
    window.JS_MORE = () => {
      const more = $('#more');
      if (!more || more.hidden) return false;
      draw(false);
      return true;
    };

    // після зміни фільтрів — на початок списку (під шапку, де рядок з фільтрами)
    const toTop = () => {
      const hdr = $('#hdr');
      const y = root.getBoundingClientRect().top + scrollY - (hdr ? hdr.offsetHeight : 0);
      if (scrollY > y + 4) scrollTo({ top: Math.max(0, y), behavior: drw.classList.contains('on') ? 'auto' : 'smooth' });
    };

    /* ---- вкладки на телефоні: Взуття, Одяг, Аксесуари, Sale і розміри під ними ---- */
    const hasSize = (p, x) => p.stock === false || avail(p, x) > 0;
    const tabNow = () => {
      if (st.sale) return 'sale';
      const gs = st.grp.concat(st.sport.length ? ['vzuttia'] : [], st.cat.map(groupOf));
      return gs.length && gs.every(g => g === gs[0]) ? gs[0] : '';
    };
    function tabs() {
      const now = tabNow();
      const saleN = SHOWN.filter(p => p.old > 0).length;
      $('#catTabs').innerHTML = GROUPS
        .map(g => [g.id, g.name, SHOWN.filter(p => groupOf(p.cat) === g.id).length])
        .concat([['sale', 'Sale', saleN]]).filter(x => x[2])
        .map(([id, n, c]) => `<button type="button" data-tab="${esc(id)}" aria-pressed="${id === now}"${id === 'sale' ? ' class="is-sale"' : ''}>${esc(n)}<i>${c}</i></button>`).join('');
      // розміри — лише ті, що є в обраному розділі; нічого не обрано — рядка немає
      const pool = !now ? [] : SHOWN.filter(p => (now === 'sale' ? p.old > 0 : groupOf(p.cat) === now)
        && (!st.cat.length || st.cat.includes(p.cat))
        && (!st.sport.length || sportsOf(p).some(x => st.sport.includes(x))));
      const list = Array.from(new Set(pool.flatMap(p => p.sizes.filter(x => hasSize(p, x)))))
        .filter(x => szGroup(x) < SZ_GROUPS.length - 1).sort(szCmp);
      const box = $('#catSzL'), at = box.scrollLeft;
      $('#catSz').hidden = list.length < 2;
      box.innerHTML = list.map(x => `<button type="button" data-szq="${esc(x)}" aria-pressed="${st.size.includes(x)}">${esc(x)}</button>`).join('');
      box.scrollLeft = at;
    }
    $('#catTabs').addEventListener('click', e => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      const id = b.dataset.tab, off = b.getAttribute('aria-pressed') === 'true';   // ще раз по обраній — знову все
      st.cat = []; st.sport = []; st.size = [];
      st.sale = !off && id === 'sale';
      st.grp = off || id === 'sale' ? [] : [id];
      st.sort = st.sale ? 'sale' : st.sort === 'sale' ? 'pop' : st.sort;
      syncUi();
      apply(true);
      $('#catSzL').scrollLeft = 0;
    });
    $('#catSzL').addEventListener('click', e => {
      const b = e.target.closest('[data-szq]');
      if (!b) return;
      const v = b.dataset.szq;
      st.size = st.size.includes(v) ? st.size.filter(x => x !== v) : st.size.concat(v);
      syncUi();
      apply(true);
    });

    // галочки, розміри й поля у «Фільтрах» — за теперішнім станом
    function syncUi() {
      $$('#flt input[data-k]').forEach(i => { i.checked = st[i.dataset.k].includes(i.value); });
      $('#fltSale').checked = st.sale;
      $$('#flt [data-sz]').forEach(i => i.setAttribute('aria-pressed', String(st.size.includes(i.dataset.sz))));
      $('#pMin').value = st.min; $('#pMax').value = st.max; q.value = st.q;
      $('#sort').value = st.sort;
    }
    // назва того, що показано: розділ, призначення, великий банер чи розпродаж
    const headName = () => {
      if (st.sale) return HEAD.sale_title || 'Розпродаж';
      // «Взуття» разом з одним призначенням — це і є те призначення: «Капці та сланці»
      if (st.sport.length === 1 && !st.grp.length && st.cat.every(x => x === 'vzuttia')) return sportFull(st.sport[0]);
      const n = st.cat.length + st.sport.length + st.grp.length;
      if (n !== 1) return '';
      return st.cat.length ? catName(st.cat[0]) : st.sport.length ? sportFull(st.sport[0]) : groupName(st.grp[0]);
    };

    /* Головна: банер чи розділ угорі — показати ці товари в каталозі й з'їхати до нього */
    const toCatalog = () => {
      const h = root.closest('section').querySelector('h2') || root;
      const hdr = $('#hdr');
      scrollTo({
        top: Math.max(0, h.getBoundingClientRect().top + scrollY - (hdr ? hdr.offsetHeight : 0) - 22),
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
      });
    };
    pick = page !== 'index' ? null : o => {
      /* Новий крок в історії: «Назад» повертає до банерів, а не виводить із сайту */
      keepScroll();
      try { history.pushState(null, '', location.href); } catch (e) {}
      Object.assign(st, { q: '', sale: false, cat: [], sport: [], grp: [], brand: [], size: [], min: '', max: '', sort: 'pop' }, o);
      if (st.sale) st.sort = 'sale';
      syncUi();
      apply(true);
      $('#catSzL').scrollLeft = 0;
      toCatalog();
    };
    if (page === 'index') watch(window, 'popstate', () => {
      Object.assign(st, fromUrl());
      syncUi();
      apply();
      scrollTo(0, readSaved().y);
    });

    // user — людина сама щось змінила: показуємо з першої порції й підіймаємо до списку
    function apply(user) {
      let list = SHOWN.slice();
      const s = norm(st.q);
      if (s) list = list.filter(p => hit(p, s));
      if (st.sale) list = list.filter(p => p.old > 0);
      if (st.cat.length) list = list.filter(p => st.cat.includes(p.cat));
      if (st.sport.length) list = list.filter(p => sportsOf(p).some(x => st.sport.includes(x)));
      if (st.grp.length) list = list.filter(p => st.grp.includes(groupOf(p.cat)));
      if (st.brand.length) list = list.filter(p => st.brand.includes(p.brand));
      // саме цей розмір є на складі, а не просто вказаний у картці; річ «під запит» возять у будь-якому
      if (st.size.length) list = list.filter(p => p.sizes.some(x => st.size.includes(x) && hasSize(p, x)));
      if (st.min) list = list.filter(p => p.price >= +st.min);
      if (st.max) list = list.filter(p => p.price <= +st.max);

      const rank = { hit: 0, new: 1, last: 2, '': 3 };
      if (st.sort === 'asc') list.sort((a, b) => a.price - b.price);
      else if (st.sort === 'desc') list.sort((a, b) => b.price - a.price);
      else if (st.sort === 'sale') list.sort((a, b) => (b.old ? b.old - b.price : 0) - (a.old ? a.old - a.price : 0));
      else {
        /* Розділами, а не врозсип: спершу все взуття, далі куртки, кофти… — у тому ж порядку,
           що й розділи в адмінці («Категорії»). Усередині розділу — хіти й новинки першими. */
        const place = p => { const i = CATS.findIndex(c => c.id === p.cat); return i < 0 ? CATS.length : i; };
        list.sort((a, b) => place(a) - place(b) || rank[a.tag] - rank[b.tag]);
      }

      const g = $('#grid');
      g.className = 'grid' + (st.view === 'list' ? ' grid--list' : '');
      g.hidden = !list.length;
      $('#none').hidden = !!list.length;
      /* Порожньо буває з трьох причин: каталог ще їде, зовсім не доїхав
         або фільтри надто вузькі. Підписи в них різні: перше — почекати,
         друге — оновити сторінку, третє — послабити фільтри. */
      if (!list.length) {
        const bare = !PRODUCTS.length;
        const wait = bare && window.JS_SLOW;
        const fail = bare && window.JS_FAIL;
        $('#noneH').textContent = wait ? 'Завантажуємо каталог'
          : fail ? 'Каталог не завантажився' : 'Під ці умови нічого немає';
        $('#noneT').textContent = wait
          ? 'Хвилинку — тягнемо свіжі залишки й ціни.'
          : fail
            ? 'Схоже, урвався звʼязок. Товари на місці — оновіть сторінку, і вони зʼявляться.'
            : 'Приберіть частину фільтрів — або замовте пошук: дістанемо потрібну модель з європейських магазинів.';
        $('#nonewish').hidden = wait || fail;
        const again = $('#noneAgain');
        if (again) again.hidden = !fail;
      }
      found = list;
      draw(true, user ? STEP : Math.max(STEP, catShown));
      if (user) toTop();

      const word = list.length === 1 ? 'позиція'
        : list.length % 10 > 1 && list.length % 10 < 5 && (list.length < 10 || list.length > 20) ? 'позиції' : 'позицій';
      $('#cnt').textContent = list.length + ' ' + word;
      $('#fltShow').textContent = 'Показати ' + list.length;

      /* активні фільтри */
      const chipsArr = [];
      if (st.q) chipsArr.push(['q', '«' + st.q + '»']);
      if (st.sale) chipsArr.push(['sale', HEAD.sale_title || 'Розпродаж']);
      st.grp.forEach(g => chipsArr.push(['grp:' + g, groupName(g)]));
      st.cat.forEach(c => chipsArr.push(['cat:' + c, catName(c)]));
      st.sport.forEach(x => chipsArr.push(['sport:' + x, sportName(x)]));
      st.brand.forEach(b => chipsArr.push(['brand:' + b, b]));
      st.size.forEach(x => chipsArr.push(['size:' + x, 'розмір ' + x]));
      if (st.min) chipsArr.push(['min', 'від ' + st.min]);
      if (st.max) chipsArr.push(['max', 'до ' + st.max]);
      $('#act').innerHTML = chipsArr.length
        ? chipsArr.map(([k, n]) => `<button type="button" data-drop="${esc(k)}">${esc(n)}${icon('close')}</button>`).join('') + '<button type="button" data-drop="all">Скинути все</button>'
        : '';
      // обрано лише вкладку — на телефоні рядок міток зайвий: вкладка й так підсвічена
      $('#act').classList.toggle('act--tab', chipsArr.length > 0 && chipsArr.every(x => /^(grp:|sale$)/.test(x[0])));
      $('#fltN').textContent = chipsArr.length || '';

      const u = new URL(location.href);
      u.search = '';
      if (st.q) u.searchParams.set('q', st.q);
      if (st.sale) u.searchParams.set('sale', '1');
      // заголовок сторінки — за тим, що справді показано
      const ds = document.body.dataset;
      const kh = page === 'katalog' && $('.page__h h1');
      const whole = s => esc(s).replace(/\S+-\S+/g, m => `<span class="nb">${m}</span>`);
      if (kh) kh.innerHTML = whole(headName() || 'Каталог');
      // на головній — заголовок каталогу й позначка в рядку розділів
      if (page === 'index') {
        const h2 = root.closest('section').querySelector('h2');
        if (h2) { if (headName()) h2.innerHTML = whole(headName()); else h2.innerHTML = HEAD.catalog_title || 'Каталог'; }
        const on = st.sale ? ['sale:1'] : st.grp.map(x => 'grp:' + x).concat(st.sport.map(x => 'sport:' + x), st.cat.map(x => 'cat:' + x));
        $$('#rail [data-pick]').forEach(a => a.classList.toggle('is-on', on.includes(a.dataset.pick)));
      }
      if (page === 'index') holdStrip(st.sport.length === 1 ? st.sport[0] : '');
      tabs();
      /* На сторінці розділу її власний розділ в адресу не пишемо; а якщо
         людина зняла його — пишемо порожній, інакше після «Оновити»
         розділ повернувся б зі сторінки. */
      const isOwn = {};
      ['cat', 'sport', 'grp'].forEach(k => {
        const mine = ds[k] || '';
        isOwn[k] = !!mine && st[k].length === 1 && st[k][0] === mine;
        if (st[k].length && !isOwn[k]) u.searchParams.set(k, st[k].join(','));
        else if (!st[k].length && mine) u.searchParams.set(k, '');
      });
      if (st.brand.length) u.searchParams.set('brand', st.brand.join(','));
      if (st.size.length) u.searchParams.set('size', st.size.join(','));
      if (st.min) u.searchParams.set('min', st.min);
      if (st.max) u.searchParams.set('max', st.max);
      if (st.sort !== 'pop') u.searchParams.set('sort', st.sort);
      if (st.view === 'list') u.searchParams.set('view', 'list');
      history.replaceState(null, '', u);
      // для Google: один розділ без інших фільтрів — його готова сторінка, інше — загальний каталог
      const sect = st.cat.concat(st.sport, st.grp);
      const justCat = sect.length === 1 && !st.sale && !st.q && !st.brand.length && !st.size.length && !st.min && !st.max && list.length;
      // головна лишається сама собою: каталог на ній — лише блок
      if (page !== 'index') setCanon(justCat ? SITE_URL + '/' + catUrl(sect[0]) : SITE_URL + '/katalog');
    }

    function resetAll() {
      st.q = ''; st.sale = false; st.cat = []; st.sport = []; st.grp = []; st.brand = []; st.size = []; st.min = ''; st.max = '';
      $$('#flt input[type=checkbox]').forEach(i => { i.checked = false; });
      $$('#flt [data-sz]').forEach(i => i.setAttribute('aria-pressed', 'false'));
      $('#pMin').value = ''; $('#pMax').value = ''; q.value = '';
      apply(true);
    }

    $('#flt').addEventListener('change', e => {
      if (e.target.id === 'fltSale') { st.sale = e.target.checked; apply(true); return; }
      const k = e.target.dataset.k;
      if (!k) return;
      const v = e.target.value;
      st[k] = e.target.checked ? st[k].concat(v) : st[k].filter(x => x !== v);
      /* Призначення — лише для взуття: «Біг» разом з «Куртками» завжди дав би
         порожньо. Обрали одне — несумісне з ним знімаємо. */
      if (e.target.checked && (k === 'sport' || k === 'cat')) {
        st.grp = [];
        if (k === 'sport') st.cat = st.cat.filter(c => c === 'vzuttia');
        else if (v !== 'vzuttia') st.sport = [];
        $$('#flt input[data-k=cat], #flt input[data-k=sport]').forEach(i => { i.checked = st[i.dataset.k].includes(i.value); });
      }
      apply(true);
    });
    $('#flt').addEventListener('click', e => {
      const b = e.target.closest('[data-sz]');
      if (!b) return;
      const v = b.dataset.sz, on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on));
      st.size = on ? st.size.concat(v) : st.size.filter(x => x !== v);
      apply(true);
    });
    let pt = 0;
    $('#flt').addEventListener('input', e => {
      if (e.target.id !== 'pMin' && e.target.id !== 'pMax') return;
      clearTimeout(pt);
      pt = setTimeout(() => { st.min = $('#pMin').value.replace(/\D/g, ''); st.max = $('#pMax').value.replace(/\D/g, ''); apply(true); }, 320);
    });
    $('#act').addEventListener('click', e => {
      const b = e.target.closest('[data-drop]');
      if (!b) return;
      const k = b.dataset.drop;
      if (k === 'all') { resetAll(); return; }
      if (k === 'q') { st.q = ''; q.value = ''; }
      else if (k === 'sale') { st.sale = false; $('#fltSale').checked = false; }
      else if (k === 'min') { st.min = ''; $('#pMin').value = ''; }
      else if (k === 'max') { st.max = ''; $('#pMax').value = ''; }
      else {
        const g = k.slice(0, k.indexOf(':')), v = k.slice(k.indexOf(':') + 1);
        st[g] = st[g].filter(x => x !== v);
        if (g === 'size') $$('#flt [data-sz]').forEach(i => { if (i.dataset.sz === v) i.setAttribute('aria-pressed', 'false'); });
        else $$('#flt input[data-k=' + g + ']').forEach(i => { if (i.value === v) i.checked = false; });
      }
      apply(true);
    });
    let qt = 0;
    q.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { st.q = q.value; apply(true); }, 260); });
    $('#sort').addEventListener('change', e => { st.sort = e.target.value; apply(true); });
    // один перемикач: натиснув — список, натиснув ще раз — назад у сітку
    $('#viewToggle').addEventListener('click', e => {
      st.view = st.view === 'grid' ? 'list' : 'grid';
      const inList = st.view === 'list';
      e.currentTarget.innerHTML = icon(inList ? 'grid' : 'rows');
      e.currentTarget.setAttribute('aria-label', inList ? 'Показати сіткою' : 'Показати списком');
      apply(true);
    });
    $('#moreBtn').addEventListener('click', () => draw(false));
    /* Довантаження на ходу. Основний шлях — спостерігач за низом списку;
       поруч простий перегляд при прокрутці, бо в деяких оболонках
       (вбудовані браузери застосунків) спостерігач мовчить. */
    const maybeMore = () => {
      const more = $('#more');
      if (!more || more.hidden) return;
      const top = more.getBoundingClientRect().top;
      if (top < innerHeight + 600) draw(false);
    };
    watch(window, 'scroll', maybeMore, { passive: true });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(e => {
        if (e[0].isIntersecting && !$('#more').hidden) draw(false);
      }, { rootMargin: '600px 0px' }).observe($('#more'));
    }
    $('#fltReset').addEventListener('click', resetAll);
    $('#nonewish').addEventListener('click', resetAll);
    $('#noneAgain').addEventListener('click', () => location.reload());

    apply();
  }

  /* Основна адреса сторінки для Google (canonical) і опис. Готові сторінки
     товарів і розділів (p/, c/ — їх робить .github/seo/build.mjs) мають
     їх у файлі; звичайні tovar?id=… і katalog?… вказують на них,
     щоб Google не бачив одну річ під кількома адресами. */
  const SITE_URL = 'https://justshopp.com.ua';
  function setCanon(href) {
    let l = document.querySelector('link[rel=canonical]');
    if (!l) { l = document.createElement('link'); l.rel = 'canonical'; document.head.appendChild(l); }
    l.href = href;
  }
  function setDesc(text) {
    const m = document.querySelector('meta[name=description]');
    if (m && text) m.setAttribute('content', text);
  }

  /* ===========================================================
     ТОВАР
     =========================================================== */
  function product() {
    // номер — з адреси (tovar?id=p977) або з готової сторінки товару (p/977-…/)
    const id = new URL(location.href).searchParams.get('id') || document.body.dataset.id;
    const p = byId(id) || GONE.filter(x => String(x.id) === String(id))[0];
    const root = $('#pdp');
    /* «Назад до каталогу»: прийшли сюди зі списку цього ж сайту — повертаємо туди
       ж, як браузерний «Назад» (те саме місце й ті самі фільтри); прийшли з Google
       чи Instagram — просто відкриваємо каталог. */
    const back = $('#pdpBack');
    if (back) {
      const fromHome = refPath === '/' || refPath === '/index.html';
      const fromList = isListPath(refPath) || fromHome;
      $('span', back).textContent = fromHome ? 'Назад' : 'Назад до каталогу';
      back.onclick = e => { if (fromList && history.length > 1) { e.preventDefault(); history.back(); } };
    }
    if (!p) {
      root.innerHTML = `<div class="empty"><p class="dsp h-md">Такої позиції немає</p><p>Можливо, вона вже поїхала до власника. Подивіться каталог або замовте пошук.</p><a class="btn" href="katalog">У каталог ${icon('arrow')}</a></div>`;
      return;
    }
    if (!gaViewed.has(p.id)) {
      gaViewed.add(p.id);
      gaEvent('view_item', { currency: 'UAH', value: Math.round(priceOf(p)), items: [gaItem(p)] });
    }
    document.title = (p.brand ? p.brand + ' ' : '') + p.name + ' — Just shop';
    if (p.itemId) setCanon(SITE_URL + '/' + prodUrl(p));
    // на готовій сторінці опис уже в файлі, і багатший (з розмірами) — не чіпаємо
    if (!document.body.dataset.id) setDesc((p.brand ? p.brand + ' ' : '') + p.name + '. Оригінал з Європи. Ціна ' + money(p.price) + '. Доставка Новою Поштою по Україні.');
    /* Розміри з кешу браузера можуть бути до 10 хвилин старі. Для
       відкритого товару питаємо базу напряму — і якщо щось змінилось,
       перемальовуємо сторінку зі справжніми залишками. */
    if (p.itemId && window.JS_DB && JS_DB.stockOf && window.JS_STOCK_ROWS) {
      JS_DB.stockOf(p.itemId).then(rows => {
        if (!Array.isArray(rows)) return;
        const old = window.JS_STOCK_ROWS.filter(r => r.item_id === p.itemId);
        const key = list => JSON.stringify(list.map(r => [r.size, r.qty, r.reserved, r.price, r.old_price]).sort());
        if (key(old) === key(rows)) return;
        window.JS_STOCK_ROWS = window.JS_STOCK_ROWS.filter(r => r.item_id !== p.itemId).concat(rows);
        if (window.JS_REDRAW) JS_REDRAW();
      }).catch(() => {});
    }
    let size = '';
    const gone = outOfStock(p);                 // усе розпродано
    const sizeGone = s => avail(p, s) <= 0;
    // один розмір на позицію — обирати нема з чого, ставимо одразу
    const oneSize = p.sizes.length === 1;
    if (oneSize) size = p.sizes[0];
    // у Telegram розмір, якого немає, можна натиснути й попросити бота написати, коли він зʼявиться
    const canWait = inTg && !!p.itemId;
    // головне фото плюс «Ще фото» — під плиткою стають маленькі квадратики
    const shots = [p.img].concat(p.pics || []).filter(Boolean);
    const showTable = p.cat !== 'aksesuary' && !/^(one size|універсальний)$/i.test(p.sizes[0] || '');

    root.innerHTML = `
      <div class="pdp__media${p.cat === 'vzuttia' ? ' pdp__media--low' : ''}">
        <div class="shot" id="shot">
          ${plate(p, { sizes: false, pics: shots })}
          ${shots.length > 1 ? `
          <button class="shot__a shot__a--p" type="button" id="shotP" aria-label="Попереднє фото">${icon('chev')}</button>
          <button class="shot__a shot__a--n" type="button" id="shotN" aria-label="Наступне фото">${icon('chev')}</button>` : ''}
        </div>
        ${shots.length > 1 ? `<div class="shots" id="shots">${shots.map((u, i) => `<button type="button" class="shots__b${i ? '' : ' on'}" data-u="${esc(u)}" aria-label="Фото ${i + 1}"><img src="${esc(u)}" alt=""></button>`).join('')}</div>` : ''}
      </div>
      <div class="pdp__i">
        <nav class="mono" style="color:var(--mut);margin-bottom:14px"><a href="katalog">Каталог</a> / <a href="${catUrl(p.cat)}">${esc(catName(p.cat))}</a></nav>
        <span class="pdp__brand">${p.brand ? esc(p.brand) + ' · ' : ''}${sku(p)}</span>
        <h1>${esc(p.name)}</h1>
        <p class="price" id="pdpPrice">${priceHtml(p, size)}</p>
        <p class="stock${p.stock === false || gone ? ' stock--out' : ''}"><i></i>${stockLine(p)}</p>
        <p class="pdp__desc">${esc(p.desc)}</p>
        <div class="pick">
          <div class="pick__h"><span>Розмір</span></div>
          ${oneSize
            ? `<p class="onesize">${esc(p.sizes[0])}</p>${canWait && sizeGone(p.sizes[0]) ? '<p class="fmsg" id="szMsg"></p>' : ''}`
            : `<div class="szpick" id="szPick">${p.sizes.map(s => `<button type="button" data-s="${esc(s)}" aria-pressed="false"${sizeGone(s) ? (canWait ? ' class="is-gone"' : ' disabled') + ' title="Немає в наявності"' : ''}>${esc(s)}</button>`).join('')}</div>
          <p class="fmsg" id="szMsg"></p>`}
          ${showTable ? `<button class="szlink" type="button" data-sizes="${sizeKind(p)}" data-sex="${sizeSex(p)}" data-brand="${shoeBrand(p)}">${icon('ruler')}Таблиця розмірів</button>` : ''}
        </div>
        <div class="pdp__cta">
          ${p.stock === false || gone
            ? `<a class="btn btn--wide" id="ask" href="${esc(CFG.tg)}" target="_blank" rel="noopener">Запитати в Telegram ${icon('tg')}</a>`
            : `<button class="btn btn--wide" id="add">Додати в кошик ${icon('cart')}</button>`}
        </div>
        <ul class="usp">
          <li>${icon('shield')}<span><b>Оригінал із перевіркою</b><span>Фото бірок, коробки й чека надсилаємо до відправлення.</span></span></li>
          <li>${icon('truck')}<span><b>Нова Пошта по Україні</b><span>${CFG.freeFrom ? 'Понад ' + money(CFG.freeFrom) + ' — доставка за наш рахунок. ' : ''}Відправлення в день оплати.</span></span></li>
          <li>${icon('box')}<span><b>Самовивіз у Києві</b><span>${esc(CFG.pickup)}</span></span></li>
          <li>${icon('clock')}<span><b>Обмін 14 днів</b><span>Якщо річ не носили й бірки на місці.</span></span></li>
        </ul>
        <div class="buy" id="buy">
          ${$('#sup') ? `<button class="buy__c" type="button" id="buySup" aria-label="Підтримка">${icon('chat')}</button>` : ''}
          <p class="buy__p"><b id="buyP"></b><span id="buyS"></span></p>
          <button class="btn" type="button" id="buyB"></button>
        </div>
      </div>`;

    /* Гортання фото: стрілки на самому знімку, мініатюри під ним,
       палець убік на телефоні й стрілки клавіатури. Перший і останній
       кадри замикаються в коло, щоб гортання не впиралося. */
    let shot = 0;
    const track = $('#track');
    const thumbs = $$('#shots [data-u]');
    const box = $('#shot');
    /* Кадри стоять поруч однією стрічкою, і ми зсуваємо її вбік. Тож
       сусідній знімок виїжджає одразу за попереднім — без порожнечі
       між ними, як гортають фото в телефоні. */
    const slide = (px, smooth) => {
      if (!track) return;
      track.style.transition = smooth ? '' : 'none';
      track.style.transform = 'translateX(' + px + ')';
    };
    // наближення пальцями (нижче): поки фото наближене, гортання вимкнене
    let zs = 1;
    const zoomed = () => zs > 1.01;
    let unzoom = () => {};
    const show = i => {
      if (shots.length < 2) return;
      unzoom();                                   // нове фото — завжди цілим кадром
      shot = (i + shots.length) % shots.length;
      thumbs.forEach((x, k) => x.classList.toggle('on', k === shot));
      slide(-shot * 100 + '%', true);
    };
    const shotsBox = $('#shots');
    if (shotsBox) shotsBox.addEventListener('click', e => {
      const b = e.target.closest('[data-u]');
      if (b) show(thumbs.indexOf(b));
    });
    const prev = $('#shotP'), next = $('#shotN');
    if (prev) prev.addEventListener('click', () => show(shot - 1));
    if (next) next.addEventListener('click', () => show(shot + 1));
    const shotBox = box;
    if (shotBox && shots.length > 1) {
      let x0 = 0, y0 = 0, dx = 0, lock = '', swiped = false;
      shotBox.addEventListener('touchstart', e => {
        /* Два пальці чи вже наближене фото — це не гортання: пальці
           зараз працюють із самим знімком. Раніше після наближення
           один палець убік перекидав на сусіднє фото. */
        if (e.touches.length > 1 || zoomed()) {
          if (lock === 'x') slide(-shot * 100 + '%', true);
          lock = 'z';
          return;
        }
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
        dx = 0; lock = ''; swiped = false;
      }, { passive: true });
      shotBox.addEventListener('touchmove', e => {
        if (lock === 'z') return;
        const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
        // перший помітний рух вирішує: гортаємо фото чи крутимо сторінку
        if (!lock && (Math.abs(mx) > 8 || Math.abs(my) > 8)) lock = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
        if (lock !== 'x') return;
        dx = mx;
        slide('calc(' + (-shot * 100) + '% + ' + Math.round(dx) + 'px)', false);
      }, { passive: true });
      shotBox.addEventListener('touchend', () => {
        if (lock !== 'x') return;
        const w = shotBox.offsetWidth || 1;
        // чверті ширини досить, щоб зрозуміти намір
        if (Math.abs(dx) > Math.min(70, w * 0.25)) { swiped = true; show(shot + (dx < 0 ? 1 : -1)); }
        else slide(-shot * 100 + '%', true);
      }, { passive: true });
      /* Натиск по самому фото прибирає стрілки, щоб не затуляли річ.
         Ще один натиск — і вони повертаються. */
      shotBox.addEventListener('click', e => {
        if (e.target.closest('.shot__a')) return;
        if (swiped) { swiped = false; return; }
        shotBox.classList.toggle('is-bare');
      });
      watch(document, 'keydown', e => {
        if (e.target.matches('input, textarea, select')) return;
        if (e.key === 'ArrowLeft') show(shot - 1);
        if (e.key === 'ArrowRight') show(shot + 1);
      });
    }

    /* ---------- приближення ----------
       На комп'ютері: ведеш мишею по фото — воно наближається в тій
       точці, де курсор. Так дивляться фактуру тканини й шви.
       На телефоні: розводиш двома пальцями. Поки наближено, один
       палець тягає кадр, а не гортає — інакше не роздивитись. */
    if (shotBox) {
      const pic = () => track ? track.children[shot] : $('.pdp__media .plate img');

      /* Мишею — наближення там, де курсор. Пальці — окремо, нижче. */
      if (matchMedia('(hover:hover)').matches) {
        shotBox.addEventListener('mousemove', e => {
          const im = pic();
          if (!im) return;
          const r = shotBox.getBoundingClientRect();
          const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
          im.style.transition = 'none';
          im.style.transformOrigin = (fx * 100) + '% ' + (fy * 100) + '%';
          im.style.transform = 'scale(2.2)';
          shotBox.classList.add('is-zoom');
        });
        shotBox.addEventListener('mouseleave', () => {
          const im = pic();
          if (im) { im.style.transition = 'transform .25s'; im.style.transformOrigin = ''; im.style.transform = ''; }
          shotBox.classList.remove('is-zoom');
        });
      }

      /* Пальцями. Два пальці наближають саме фото, а не сторінку:
         точка між пальцями лишається під ними, як у галереї телефона.
         Поки наближено, один палець тягає кадр, і край знімка не
         відʼїжджає всередину рамки. Подвійний дотик — наблизити в цьому
         місці або повернути як було. */
      let zx = 0, zy = 0, pin = null, pan = null;
      let tap = null, lastTap = null, moved = false;
      const MAX = 4;
      const fit = () => {
        const mx = (zs - 1) * shotBox.offsetWidth / 2, my = (zs - 1) * shotBox.offsetHeight / 2;
        zx = Math.max(-mx, Math.min(mx, zx));
        zy = Math.max(-my, Math.min(my, zy));
      };
      const paint = smooth => {
        const im = pic();
        if (!im) return;
        im.style.transition = smooth ? 'transform .25s' : 'none';
        im.style.transformOrigin = '';
        im.style.transform = zoomed() ? 'translate(' + zx + 'px,' + zy + 'px) scale(' + zs + ')' : '';
        shotBox.classList.toggle('is-zoom', zoomed());
      };
      unzoom = () => {
        if (zs === 1 && !zx && !zy) return;
        zs = 1; zx = 0; zy = 0;
        paint(true);
      };
      // координати відносно центру кадру
      const rel = t => {
        const r = shotBox.getBoundingClientRect();
        return [t.clientX - r.left - r.width / 2, t.clientY - r.top - r.height / 2];
      };
      const mid = (a, b) => { const p = rel(a), q = rel(b); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
      const gap = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
      const begin = e => {
        if (e.touches.length === 2) {
          const a = e.touches[0], b = e.touches[1];
          pin = { d: gap(a, b), s: zs, m: mid(a, b), x: zx, y: zy };
          pan = null; tap = null;
        } else if (e.touches.length === 1) {
          pan = zoomed() ? { p: rel(e.touches[0]), x: zx, y: zy } : null;
        }
      };
      shotBox.addEventListener('touchstart', e => {
        if (e.touches.length === 1) { tap = { t: Date.now(), p: rel(e.touches[0]) }; moved = false; }
        begin(e);
      }, { passive: true });
      shotBox.addEventListener('touchmove', e => {
        if (e.touches.length === 2 && pin) {
          e.preventDefault();                       // сторінку не наближаємо — лише фото
          const a = e.touches[0], b = e.touches[1];
          const sc = Math.max(1, Math.min(MAX, pin.s * gap(a, b) / pin.d));
          const m = mid(a, b);
          zx = m[0] - (pin.m[0] - pin.x) * sc / pin.s;
          zy = m[1] - (pin.m[1] - pin.y) * sc / pin.s;
          zs = sc; fit(); paint(false);
          return;
        }
        if (e.touches.length !== 1) return;
        if (tap) {
          const p = rel(e.touches[0]);
          if (Math.hypot(p[0] - tap.p[0], p[1] - tap.p[1]) > 10) moved = true;
        }
        if (pan) {
          e.preventDefault();
          const p = rel(e.touches[0]);
          zx = pan.x + p[0] - pan.p[0];
          zy = pan.y + p[1] - pan.p[1];
          fit(); paint(false);
        }
      }, { passive: false });
      shotBox.addEventListener('touchend', e => {
        // один палець із двох підняли — тягнемо далі без стрибка
        if (e.touches.length === 1) { pin = null; begin(e); return; }
        if (e.touches.length) return;
        const wasPin = !!pin;
        pin = null; pan = null;
        if (wasPin && zs < 1.08) { unzoom(); return; }  // майже не наблизили — повертаємо рівно
        if (wasPin || !tap || moved) { tap = null; return; }
        const now = Date.now();
        if (lastTap && now - lastTap.t < 320 &&
            Math.hypot(tap.p[0] - lastTap.p[0], tap.p[1] - lastTap.p[1]) < 30) {
          if (zoomed()) unzoom();
          else {
            zs = 2.5;
            zx = -tap.p[0] * (zs - 1);
            zy = -tap.p[1] * (zs - 1);
            fit(); paint(true);
          }
          lastTap = null;
        } else lastTap = { t: now, p: tap.p };
        tap = null;
      }, { passive: true });
      // iPhone наближає сторінку власними жестами — зупиняємо їх над фото
      shotBox.addEventListener('gesturestart', e => e.preventDefault());
    }

    const szPick = $('#szPick');
    const askWait = s => {
      const m = $('#szMsg');
      if (!m) return;
      m.classList.remove('fmsg--ask');
      m.innerHTML = (oneSize ? 'Зараз немає в наявності. ' : 'Розміру ' + esc(s) + ' зараз немає. ')
        + '<button type="button" class="szwait">Повідомити, коли зʼявиться</button>';
      $('.szwait', m).addEventListener('click', e => {
        e.target.disabled = true;
        tgReady.then(t => (t ? t.wait(p.itemId, dbSize(p, s)) : 'fail')).then(r => {
          m.textContent = r === 'ok' ? 'Домовились: напишемо вам у Telegram, щойно зʼявиться.'
            : r === 'deny' ? 'Щоб написати вам, боту потрібен дозвіл. Натисніть розмір ще раз.'
            : 'Не вийшло: немає звʼязку. Спробуйте за хвилину.';
        });
      });
    };
    if (canWait && oneSize && sizeGone(p.sizes[0])) askWait(p.sizes[0]);
    if (szPick) szPick.addEventListener('click', e => {
      const b = e.target.closest('[data-s]');
      if (!b) return;
      if (b.classList.contains('is-gone')) {
        size = '';
        $$('#szPick [data-s]').forEach(x => x.setAttribute('aria-pressed', 'false'));
        askWait(b.dataset.s);
        return;
      }
      pick(b.dataset.s);
    });
    function pick(s) {
      size = s;
      picked = { id: p.id, size };
      szPick.classList.remove('szpick--ask');
      const ask = $('#szMsg');
      if (ask) ask.classList.remove('fmsg--ask');
      $$('#szPick [data-s]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.s === s)));
      $('#pdpPrice').innerHTML = priceHtml(p, size);
      // останні одиниці варто показати ще до кошика
      $('#szMsg').textContent = lowLeft(p, size) ? 'Залишилось ' + avail(p, size) : '';
      paintBuy();
    }
    const cta = $('#add') || $('#ask');

    /* ---------- смужка покупки внизу екрана (телефон) ----------
       На телефоні велика кнопка стоїть нижче першого екрана: у грудні 2026
       товар відкрили 659 людей, а в кошик поклали 26. Смужка тримає ціну й
       кнопку на очах, а щойно велика кнопка на екрані — ховається. */
    const buy = $('#buy'), buyB = $('#buyB');
    function paintBuy() {
      const n = p.sizes.filter(s => !sizeGone(s)).length;
      $('#buyP').textContent = (!size && p.from ? 'від ' : '') + money(size ? priceOf(p, size) : p.price);
      $('#buyS').textContent = cta.id === 'ask' ? 'Під запит'
        : !size ? n + NB + (n % 10 === 1 && n % 100 !== 11 ? 'розмір' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? 'розміри' : 'розмірів')
        : /^(one size|універсальний)$/i.test(size) ? 'Один розмір' : 'Розмір ' + size;
      buyB.textContent = cta.id === 'ask' ? 'Запитати' : size ? 'Додати в кошик' : 'Обрати розмір';
    }
    const seeBuy = () => {
      const r = cta.getBoundingClientRect();
      const on = r.top > innerHeight - 24 || r.bottom < 80;
      buy.classList.toggle('buy--off', !on);
      document.body.classList.toggle('has-buy', on);
    };
    paintBuy();
    seeBuy();
    let bt = 0;
    watch(window, 'scroll', () => { if (!bt) bt = setTimeout(() => { bt = 0; seeBuy(); }, 60); }, { passive: true });
    watch(window, 'resize', seeBuy);
    buyB.addEventListener('click', () => {
      if (cta.id === 'ask' || size) { cta.click(); return; }
      askSize('Оберіть розмір');
    });
    if ($('#buySup')) $('#buySup').addEventListener('click', e => {
      e.stopPropagation();                      // інакше цей самий дотик одразу закриє меню
      const b = $('#sup .sup__btn');
      if (b) b.click();
    });
    // підсвітити розміри й підвести до них
    function askSize(text) {
      const m = $('#szMsg');
      if (m) { m.textContent = text; m.classList.add('fmsg--ask'); }
      if (!szPick) return;
      szPick.classList.remove('szpick--ask');
      void szPick.offsetWidth;                  // щоб тремтіння повторилось на другий натиск
      szPick.classList.add('szpick--ask');
      szPick.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    // сторінку перемалювали зі свіжими залишками — обраний розмір лишається
    // «Підтримка» намалювалась раніше за товар — хай перевірить, чи не закриває кнопку
    window.dispatchEvent(new Event('scroll'));
    if (szPick && picked.id === p.id && p.sizes.indexOf(picked.size) >= 0 && !sizeGone(picked.size)) pick(picked.size);
    if (cta.id === 'add') {
      cta.addEventListener('click', () => {
        if (!size) {
          /* Тиха сіра підказка лишалась непоміченою — людина тиснула
             кнопку ще раз і думала, що кошик зламаний. */
          askSize('Спершу оберіть розмір');
          toast('Ви не обрали розмір');
          return;
        }
        // у кошику може вже лежати остання одиниця цього ж розміру
        const n = avail(p, size);
        if (inCart(p.id, size) + 1 > n) {
          const msg = n === 0 ? 'Цього розміру вже немає' : 'Більше немає: на складі ' + n;
          if ($('#szMsg')) $('#szMsg').textContent = msg;
          toast(msg);                           // напис біля розмірів може бути за екраном
          return;
        }
        addToCart(p.id, size, 1);
        addedBox(p, size);
      });
    }

    const near = SHOWN.filter(x => x.id !== p.id && (x.cat === p.cat || x.brand === p.brand)).slice(0, 4);
    if (near.length) $('#near').innerHTML = near.map(card).join('');
    else $('#nearSec').hidden = true;

  }

  /* ===========================================================
     НОВА ПОШТА
     =========================================================== */
  const NP_URL = 'https://api.novaposhta.ua/v2.0/json/';
  /* Відділення — це два типи: поштові й вантажні (до 1000 кг), посилки
     приймають обидва. Разом із поштоматами це весь довідник. */
  const NP_TYPE = {
    np_branch: ['841339c7-591a-42e2-8233-7a0a00f0ed6f', '9a68df70-0267-42a8-bb5c-37f427e36ee4'],
    np_postomat: ['f9316480-5f2d-425d-bc2c-ac7cd29decf0']
  };
  let npDown = false;

  const npCall = (modelName, calledMethod, methodProperties) =>
    npAsk(modelName, calledMethod, methodProperties).then(j => j.data || []);

  // уся відповідь, а не лише data: у info лежить, скільки записів є насправді
  function npAsk(modelName, calledMethod, methodProperties) {
    return fetch(NP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: CFG.npApiKey || '', modelName, calledMethod, methodProperties })
    }).then(r => r.json())
      .catch(err => { npDown = true; throw err; })
      .then(j => {
        npDown = false;
        if (!j.success) throw new Error((j.errors || []).join(', ') || 'np');
        return j;
      });
  }

  /* Відділення й поштомати міста. За раз Нова Пошта віддає до 500 точок, а в
     Києві самих відділень понад 600, тож беремо всі сторінки. Де точок понад
     NP_FULL (поштоматів у Києві сім тисяч), усе не вантажимо: лишається перша
     сторінка, а далі шукає сама Нова Пошта — npFind. Скільки точок лишилось
     на сервері, каже list.more. */
  const NP_PAGE = 500, NP_FULL = 1500;
  const NP_SHUT = /закритого типу|фулфілмент|\(приватний\)/i;    // сюди посилку не відправиш
  function npPoints(ref, dlv, props) {
    const pages = async type => {
      const page = n => npAsk('AddressGeneral', 'getWarehouses', Object.assign({
        CityRef: ref, TypeOfWarehouseRef: type, Limit: String(NP_PAGE), Page: String(n), Language: 'UA'
      }, props));
      const one = await page(1);
      const total = Number((one.info || {}).totalCount) || 0;
      const rest = [];
      if (total <= NP_FULL) for (let n = 2; n <= Math.ceil(total / NP_PAGE); n++) rest.push(page(n));
      const ws = [one].concat(await Promise.all(rest)).reduce((a, j) => a.concat(j.data || []), []);
      return { ws: ws, more: Math.max(0, total - ws.length) };
    };
    return Promise.all(NP_TYPE[dlv].map(pages)).then(parts => {
      const seen = new Set();
      const res = w => /тільки\s+для\s+мешканців/i.test(w.Description);
      const no = w => Number(String(w.Number).replace(/\D/g, '')) || 0;
      const list = parts.reduce((a, p) => a.concat(p.ws), [])
        .filter(w => !NP_SHUT.test(w.Description) && !seen.has(w.Ref) && seen.add(w.Ref))
        .sort((x, y) => res(x) - res(y) || no(x) - no(y))
        .map(w => ({ v: w.Ref, t: w.Description, n: String(w.Number), s: res(w) ? 'лише для мешканців будинку' : '' }));
      list.more = parts.reduce((n, p) => n + p.more, 0);
      return list;
    });
  }

  /* Пошук там, де весь перелік не завантажено. Сервер знає або точний номер,
     або шматок назви підряд: «антоновича 72» він не знаходить, бо в назві між
     ними кома. Тож питаємо за найдовшим словом, а решту звіряємо тут. */
  const NP_WORD = /^(вул|вулиця|просп|проспект|бул|бульв|бульвар|пров|провул|провулок|пл|площа|буд|будинок|поштомат|відділення|номер|нова|пошта|нової|пошти)$/;
  const npBare = q => norm(q).split(' ').filter(x => x && !NP_WORD.test(x)).join(' ');   // без «вулиця», «відділення»
  function npFind(ref, dlv, q) {
    const raw = q.toLowerCase().split(/[^0-9a-zа-яіїєґ'’ʼ`]+/).filter(x => norm(x) && !NP_WORD.test(norm(x)));
    const words = raw.map(norm);
    if (!words.length) return npPoints(ref, dlv);          // набрали поки що саме «вулиця»
    const digits = x => /^\d/.test(x);
    const num = words.length === 1 && /^\d+$/.test(words[0]) ? words[0] : '';
    // апостроф у довіднику буває різний, тож беремо шматок слова без нього
    const word = raw.filter(x => !digits(x)).reduce((a, x) => a.concat(x.split(/['’ʼ`]/)), [])
      .sort((x, y) => y.length - x.length)[0] || words[0];
    return Promise.all([
      num ? npPoints(ref, dlv, { WarehouseId: num }) : [],
      npPoints(ref, dlv, { FindByString: word })
    ]).then(([exact, found]) => {
      const seen = new Set(exact.map(x => x.v));
      const near = x => {
        if (num) return x.n.indexOf(num) === 0;            // «652» — спершу №652…, потім будинки 652
        const a = ' ' + norm(x.t.slice(x.t.indexOf(':') + 1)) + ' ';
        return words.filter(digits).every(w => a.indexOf(' ' + w + ' ') >= 0);
      };
      const list = exact.concat(found.filter(x => {
        if (seen.has(x.v)) return false;
        if (num) return true;
        // будинок шукаємо лише в адресі: «72» — це не поштомат №7276
        const t = norm(x.t), a = ' ' + norm(x.t.slice(x.t.indexOf(':') + 1));
        return words.every(w => (digits(w) ? x.n === w || a.indexOf(' ' + w) >= 0 : t.indexOf(w) >= 0));
      }).sort((x, y) => !!x.s - !!y.s || near(y) - near(x)));
      list.more = found.more;
      return list;
    });
  }

  /* ===========================================================
     Свій випадний список

     Системний <select> на телефоні перетворюється на айфонівський
     барабан, а поле з підказками вимагає спершу вгадати, що вводити.
     Тут одне й те саме на всіх пристроях: натиснув — побачив список,
     згори рядок пошуку, як треба.

     opts: { items, value, search, placeholder, onPick, onOpen, find }
     items — масив { v, t, s, n } (значення, назва, дрібний підпис, номер).
     items.more — скільки рядків лишилось на сервері; тоді шукає find(запит).
     =========================================================== */
  function dropdown(host, opts) {
    const o = opts || {};
    let items = o.items || [], open = false, cur = o.value || '';
    let shown = items, note = '', turn = 0, timer = 0;
    let got = cur && o.text ? { v: cur, t: o.text } : null;   // обране раніше, доки перелік ще не завантажено

    /* Поле-список: доки закрите, показує обране. Щойно відкрили — у тому
       самому рядку стає поле пошуку, щоб не шукати очима, куди писати. */
    host.classList.add('dd');
    host.innerHTML =
      '<div class="dd__b" role="combobox" tabindex="0" aria-haspopup="listbox" aria-expanded="false">' +
        '<span class="dd__v"></span>' +
        (o.search ? '<input class="dd__s" type="text" autocomplete="off" hidden>' : '') +
        icon('chev') +
      '</div>' +
      '<div class="dd__p" hidden>' +
        '<div class="dd__l" role="listbox"></div>' +
      '</div>';

    const btn = $('.dd__b', host), val = $('.dd__v', host), pan = $('.dd__p', host);
    const inp = $('.dd__s', host), list = $('.dd__l', host);

    const label = () => {
      const it = items.find(x => x.v === cur) || (got && got.v === cur ? got : null);
      val.textContent = it ? it.t : (o.placeholder || '');
      val.classList.toggle('dd__v--empty', !it);
    };
    const say = text => { shown = []; list.innerHTML = '<p class="dd__more">' + esc(text) + '</p>'; };
    const paint = q => {
      const s = norm(q || ''), my = ++turn;
      clearTimeout(timer);
      // ще вантажиться або не завантажилось — «такого немає» казати рано
      if (!items.length && note) { say(note); return; }
      if (items.more && o.find) {
        if (s.length < 2) { draw(items, items.more); return; }
        say('Шукаємо…');
        timer = setTimeout(() => {
          const mine = f => r => { if (my === turn && open) f(r); };
          o.find(q).then(mine(r => draw(r, r.more || 0)), mine(() => say('Нова Пошта не відповідає')));
        }, 350);
        return;
      }
      /* Довгий список не малюємо цілком: браузер задихнеться на шести
         тисячах рядків, а людині стільки й не треба — далі вона шукає. */
      /* Спершу ті, чия назва починається із запиту: на «київ» людина
         чекає Київ, а не Андріївку в Київській області. */
      /* А на «3» — відділення №3, а не всі сто шістдесят, де є трійка. */
      const bare = o.bare ? o.bare(s) : s;
      const find = s => {
        const rank = x => { const t = norm(x.t); return x.n === bare ? -1 : t.indexOf(s) === 0 ? 0 : (t.indexOf(s) >= 0 ? 1 : 2); };
        return items.filter(x => norm(x.t).indexOf(s) >= 0).sort((x, y) => rank(x) - rank(y) || x.t.length - y.t.length);
      };
      let hit = s ? find(s) : items;
      if (!hit.length && bare !== s) hit = bare ? find(bare) : items;   // «вулиця Антоновича», а в назві «вул.»
      draw(hit, 0);
    };
    const draw = (hit, more) => {
      shown = hit.slice(0, 120);
      const left = hit.length - shown.length + more;
      list.innerHTML = shown.length
        ? shown.map(x => '<button class="dd__i' + (x.v === cur ? ' on' : '') + '" type="button" role="option" data-v="' + esc(x.v) + '">' +
            esc(x.t) + (x.s ? '<em>' + esc(x.s) + '</em>' : '') + '</button>').join('') +
          (left ? '<p class="dd__more">Ще ' + left + ' — уточніть пошук</p>' : '')
        : '<p class="dd__more">' + (more ? 'Уточніть пошук' : o.empty || 'Нічого не знайшлось') + '</p>';
    };

    const shut = () => {
      if (!open) return;
      open = false; pan.hidden = true; host.classList.remove('is-open');
      btn.setAttribute('aria-expanded', 'false');
      if (inp) { inp.hidden = true; inp.value = ''; }
      val.hidden = false;
    };
    const show = () => {
      if (open) return;
      open = true; pan.hidden = false; host.classList.add('is-open');
      btn.setAttribute('aria-expanded', 'true');
      if (inp) {
        inp.value = '';
        inp.placeholder = val.textContent || o.search || '';
        inp.classList.remove('dd__s--type');
        inp.hidden = false;
        val.hidden = true;
        setTimeout(() => inp.focus(), 30);
      }
      paint('');
      if (o.onOpen) o.onOpen(api);
    };

    btn.addEventListener('click', () => {
      if (open) { if (!inp) shut(); return; }
      /* Поле може бути ще не готове — наприклад, відділення без міста.
         Тоді не відкриваємо порожнечу, а кажемо, чого бракує. */
      if (o.guard && !o.guard()) return;
      show();
    });
    btn.addEventListener('keydown', e => {
      if (e.key === ' ' && e.target === inp) return;     // пробіл у пошуку: «антоновича 72»
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); btn.click(); }
    });
    /* Поки нічого не набрали, миготлива риска в полі лише відвертає увагу:
       людина обирає зі списку. Зʼявляється, щойно почали друкувати. */
    if (inp) inp.addEventListener('input', () => {
      inp.classList.toggle('dd__s--type', !!inp.value);
      paint(inp.value);
    });
    list.addEventListener('click', e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      cur = b.dataset.v;
      const it = got = shown.find(x => x.v === cur);
      label(); shut();
      if (o.onPick) o.onPick(it || { v: cur });
    });
    watch(document, 'click', e => { if (!host.contains(e.target)) shut(); });
    watch(document, 'keydown', e => { if (e.key === 'Escape') shut(); });

    const api = {
      set items(next) { items = next || []; note = ''; if (open) paint(inp ? inp.value : ''); label(); },
      get items() { return items; },
      set value(v) { cur = v; label(); },
      get value() { return cur; },
      set placeholder(t) { o.placeholder = t; label(); },
      busy(text) { note = text; say(text); },
      close: shut,
    };
    label();
    return api;
  }

  /* Повний довідник Нової Пошти: одинадцять тисяч міст, селищ і сіл.
     Раніше бралися лише перші сім тисяч, і все, що за літерою «С»,
     не знаходилось. Тягнемо все раз і тримаємо тиждень у браузері,
     далі пошук і відбір за областю йдуть без мережі. */
  const CITY_BOX = 'js_np_places';
  let cityJob = null;
  function npCities() {
    if (cityJob) return cityJob;
    try {
      const box = JSON.parse(localStorage.getItem(CITY_BOX) || 'null');
      if (box && box.at && Date.now() - box.at < 7 * 24 * 3600 * 1000 && box.list && box.list.length) {
        cityJob = Promise.resolve(box.list);
        return cityJob;
      }
    } catch (e) {}
    cityJob = (async () => {
      const out = [];
      for (let page = 1; page <= 40; page++) {
        const d = await npCall('Address', 'getCities', { Limit: '500', Page: String(page) });
        d.forEach(c => out.push({
          v: c.Ref, t: c.Description,
          // у самій назві вже є район і область, тож підпис додаємо лише коли його немає
          s: c.Description.includes('(') ? '' : (c.AreaDescription ? c.AreaDescription + ' обл.' : ''),
          a: c.AreaDescription || '',
        }));
        if (d.length < 500) break;
      }
      try { localStorage.setItem(CITY_BOX, JSON.stringify({ at: Date.now(), list: out })); } catch (e) {}
      return out;
    })();
    cityJob.catch(() => { cityJob = null; });
    return cityJob;
  }

  /* Області беремо з того самого довідника — окремий запит не потрібен */
  const areasOf = list => Array.from(new Set(list.map(c => c.a).filter(Boolean)))
    .sort((x, y) => x.localeCompare(y, 'uk'))
    .map(x => ({ v: x, t: x + ' область' }));

  /* випадний список під полем */
  function autocomplete(input, opts) {
    const list = document.createElement('ul');
    list.className = 'ac';
    list.hidden = true;
    input.insertAdjacentElement('afterend', list);
    let timer = 0, reqId = 0, rows = [], active = -1;

    const close = () => { list.hidden = true; active = -1; };
    const show = (data, msg) => {
      rows = data || [];
      active = -1;
      list.innerHTML = msg
        ? `<li class="ac__msg">${esc(msg)}</li>`
        : rows.map((r, i) => `<li class="ac__item" data-i="${i}"><b>${esc(r.title)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</li>`).join('');
      list.hidden = false;
    };
    const run = () => {
      const q = (opts.query ? opts.query(input.value) : input.value.trim());
      if (q.length < (opts.min == null ? 2 : opts.min)) { close(); return; }
      const my = ++reqId;
      show([], 'Шукаємо…');
      opts.load(q).then(data => {
        if (my !== reqId) return;
        data.length ? show(data) : show([], 'Нічого не знайшли');
      }).catch(err => {
        if (my !== reqId) return;
        show([], err && err.msg ? err.msg : 'Нова Пошта не відповідає — впишіть вручну');
        if (opts.onError) opts.onError();
      });
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 260); });
    input.addEventListener('focus', () => { if (opts.min === 0 || input.value.trim().length >= 2) run(); });
    input.addEventListener('blur', () => setTimeout(close, 180));
    input.addEventListener('keydown', e => {
      if (list.hidden || !rows.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length;
        $$('.ac__item', list).forEach((el, i) => el.classList.toggle('on', i === active));
      } else if (e.key === 'Enter' && active > -1) {
        e.preventDefault();
        opts.pick(rows[active]); close();
      } else if (e.key === 'Escape') close();
    });
    list.addEventListener('mousedown', e => {
      const it = e.target.closest('.ac__item');
      if (!it) return;
      e.preventDefault();
      opts.pick(rows[+it.dataset.i]);
      close();
    });
    return { close };
  }

  /* ===========================================================
     КОШИК І ОФОРМЛЕННЯ
     =========================================================== */
  const DLV = [
    { id: 'np_branch', n: 'Відділення Нової Пошти', d: 'Приїде за 1—2 дні по Україні', c: 'За тарифом НП' },
    { id: 'np_postomat', n: 'Поштомат Нової Пошти', d: 'Заберете, коли зручно, цілодобово', c: 'За тарифом НП' },
    { id: 'np_courier', n: 'Курʼєр Нової Пошти', d: 'Привезуть на вашу адресу', c: 'За тарифом НП' },
    { id: 'pickup', n: 'Самовивіз, Київ', d: 'Адресу надсилаємо після підтвердження', c: '0 грн' }
  ];
  /* «Карткою на сайті» видно завжди, але приймає оплату лише тоді, коли
     в адмінці вписано токен monobank (див. payOn у checkout). Оплати за
     реквізитами на сайті немає: реквізити лишились тільки для передоплати
     речей під запит в особистих. */
  const PAY = [
    { id: 'online', n: 'Карткою на сайті', d: 'Visa, Mastercard, Apple Pay чи Google Pay — через monobank', for: 'all', online: true },
    { id: 'cod', n: 'Накладений платіж', d: 'Оплата при отриманні, комісію бере НП', for: 'np' },
    { id: 'cash', n: 'Готівкою при самовивозі', d: 'Розрахунок на місці', for: 'pickup' }
  ];

  /* ===========================================================
     ОПЛАТА КАРТКОЮ (monobank)
     =========================================================== */
  /* Підпис платежу робить функція в Supabase — там лежить приватний ключ.
     Сюди приходять лише готові data й signature, а суму функція бере з бази. */
  function payGo(id, ref) {
    const here = location.origin + location.pathname + '?paid=' + encodeURIComponent(ref) + '&o=' + id;
    return tgReady.then(t => (t ? t.payBack(id, ref) : ''))
      .then(back => fetch(JS_FN + '?pay=' + id + '&back=' + encodeURIComponent(back || here), { method: 'POST' }))
      .then(r => r.json())
      .then(r => {
        if (!r || r.ok === false) throw new Error((r && r.error) || 'pay');
        /* monobank дає готове посилання на свою сторінку оплати;
           форма лишилась для інших банків, якщо колись знадобляться. */
        if (r.redirect) {
          rememberInvoice(r.invoice);
          if (window.JS_TG) payInTg(id, ref, r.redirect); else location.href = r.redirect;
          return;
        }
        if (!r.data || !r.signature) throw new Error('pay');
        const f = document.createElement('form');
        f.method = 'POST'; f.action = r.url; f.acceptCharset = 'utf-8'; f.hidden = true;
        [['data', r.data], ['signature', r.signature]].forEach(([k, v]) => {
          const i = document.createElement('input');
          i.type = 'hidden'; i.name = k; i.value = v;
          f.appendChild(i);
        });
        document.body.appendChild(f);
        f.submit();
      });
  }

  /* У Telegram сторінку банку відкриваємо у звичайному браузері телефона: лише там
     працюють Apple Pay, Google Pay і застосунок monobank. Відкрити її Telegram дозволяє
     тільки з натиску, тому — кнопка. Магазин тим часом сам чекає, коли гроші дійдуть. */
  function payInTg(id, ref, url) {
    const wrap = $('#co') || $('#done');
    if (!wrap) return;
    const sum = (readPaying() || {}).sum;
    wrap.outerHTML = `<div class="done" id="done">
      <h1 class="dsp h-md">Лишилось оплатити</h1>
      <p class="lead" style="max-width:46ch;margin:0 auto">Відкриється захищена сторінка monobank: картка, Apple Pay чи Google Pay. Після оплати поверніться сюди. Замовлення чекає 10 хвилин.</p>
      <p class="done__code">Номер ${esc(ref)}</p>
      <div class="done__cta">
        <button type="button" class="btn" id="payTg">${sum ? 'Оплатити ' + money(sum) : 'Оплатити'} ${icon('arrow')}</button>
        <button type="button" class="btn btn--gh" id="payNo">Повернутись у кошик</button>
      </div>
    </div>`;
    window.scrollTo({ top: 0 });
    const cart0 = () => location.replace(location.pathname);     // кошик сам поверне речі й скасує замовлення
    $('#payTg').addEventListener('click', () => JS_TG.open(url));
    $('#payNo').addEventListener('click', cart0);
    let timer = 0;
    const ask = () => {
      clearTimeout(timer);
      if (!$('#payTg')) return;                                  // екран уже інший
      if (document.hidden) return;                               // повернеться — спитаємо одразу
      fetch(JS_FN + '?paystate=' + id + '&ref=' + encodeURIComponent(ref)).then(r => r.json()).then(r => {
        if (!$('#payTg')) return;
        if (r && r.ok && r.state === 'paid') { forgetPaying(); payScreen(id, ref, 'paid'); return; }
        if (r && r.ok && (r.state === 'failed' || r.state === 'refunded' || r.status === 'cancelled')) { cart0(); return; }
        timer = setTimeout(ask, 3000);
      }).catch(() => { timer = setTimeout(ask, 5000); });
    };
    document.addEventListener('visibilitychange', ask);
    timer = setTimeout(ask, 3000);
  }

  /* Під «Замовлення прийнято» й «Оплату отримали» в Telegram: звідки чекати номер ТТН.
     Без дозволу бот писати не може — питаємо один раз, далі лишається кнопка. */
  function tgNote() {
    const box = $('#tgNote');
    if (!box) return;
    tgReady.then(t => {
      if (!t) return;
      const done = () => { box.textContent = 'Номер ТТН і звістка, що посилка приїхала, прийдуть вам у Telegram.'; };
      const ask = () => t.askWrite().then(yes => {
        if (yes) { done(); return; }
        box.innerHTML = '<button type="button" class="btn btn--gh" id="tgYes">Отримати номер ТТН у Telegram</button>';
        $('#tgYes').addEventListener('click', ask);
      });
      ask();
    });
  }

  /* Екран після оплати. Банк повертає покупця сюди і коли вийшло, і коли
     ні, тож не віримо самому поверненню: питаємо базу, що з оплатою. */
  /* Екрана «Оплата не пройшла» немає: не оплатили — людина одразу в
     кошику (backToCart). Тут лишились лише «оплачено», «перевіряємо»,
     «банк ще думає», «не завершили» (коли цей браузер не знає, що
     лежало в кошику) і «сторінка оплати не відкрилась». */
  function payScreen(id, ref, state) {
    const wrap = $('#co') || $('#done');
    if (!wrap) return;
    const ok = state === 'paid';
    const gone = state === 'cancelled';
    const wait = state === 'check';
    const slow = state === 'slow';
    const broken = state === 'broken';
    const title = ok ? 'Оплату отримали' : gone ? 'Оплату не завершили' : wait ? 'Перевіряємо оплату…' : slow ? 'Банк ще перевіряє оплату' : 'Оплата не відкрилась';
    const lead = ok ? 'Замовлення вже в роботі. Незабаром звʼяжемося з вами, щоб підтвердити відправку.'
      : gone ? 'Замовлення скасовано, товар повернувся в продаж. Якщо річ ще потрібна — оформіть замовлення ще раз.'
      : wait ? 'Це займає кілька секунд.'
      : slow ? 'Щойно банк підтвердить оплату, замовлення піде в роботу, і ми звʼяжемося з вами. Сторінку можна закрити.'
      : 'Замовлення збережене, але сторінка оплати не відкрилась. Спробуйте ще раз — якщо не оплатити протягом 10 хвилин, замовлення скасується само.';
    wrap.outerHTML = `<div class="done" id="done">
      ${ok ? `<div class="done__ok">${icon('check')}</div>` : ''}
      <h1 class="dsp h-md">${title}</h1>
      <p class="lead" style="max-width:46ch;margin:0 auto">${lead}</p>
      <p class="done__code">Номер ${esc(ref)}</p>
      ${ok && inTg ? '<p class="fhint" id="tgNote" style="margin-bottom:14px"></p>' : ''}
      <div class="done__cta">
        ${broken ? `<button type="button" class="btn" id="payAgain">Спробувати ще раз ${icon('arrow')}</button>`
          : `<a class="btn" href="katalog">Повернутися в каталог ${icon('arrow')}</a>`}
      </div>
    </div>`;
    if (ok) tgNote();
    const again = $('#payAgain');
    if (again) again.addEventListener('click', () => {
      again.disabled = true; again.textContent = 'Відкриваю оплату…';
      rememberPaying(id, ref);
      payGo(id, ref).catch(() => { again.disabled = false; again.textContent = 'Спробувати ще раз'; toast('Оплата не відкрилась — спробуйте за хвилину'); });
    });
  }

  /* Неоплачене замовлення: «Назад» зі сторінки банку чи будь-який
     наступний захід у кошик — речі одразу знову в кошику, без жодних
     проміжних екранів, а замовлення тим часом скасовуємо. Бот спершу
     питає банк: якщо гроші таки пішли, нічого не скасовує — тоді
     забираємо речі з кошика й ведемо на екран оплати. Анулює рахунок і
     повертає річ у продаж теж бот. Поки скасування не закінчилось, річ
     ще в цьому замовленні — тож перевірка наявності й «Оформити» чекають
     на undoing. Немає звʼязку — речі однаково в кошику, а «Оформити»
     спершу ще раз спробує скасувати. */
  const canUndo = p => !!(p && p.id && p.invoice && (p.lines || []).length);
  // ok — скасовано (чи вже не було чого), paid — гроші пішли; помилка — немає звʼязку
  const cancelPay = p => fetch(JS_FN + '?paycancel=' + p.id + '&inv=' + encodeURIComponent(p.invoice), { method: 'POST' })
    .then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
    .then(r => (r && r.error === 'paid' ? 'paid' : 'ok'));
  const later = ms => new Promise(r => setTimeout(r, ms));
  // before — кошик до того, як у нього повернули речі: якщо оплата таки пройшла, вертаємо як було
  function undoPay(p, before) {
    return cancelPay(p)
      .catch(() => later(1500).then(() => cancelPay(p)))
      .catch(() => later(3000).then(() => cancelPay(p)))
      .then(res => {
        if (res === 'paid') {
          if (before) { cart = before; writeCart(cart); }
          location.replace(location.pathname + '?paid=' + encodeURIComponent(p.ref) + '&o=' + p.id);
          return 'paid';
        }
        forgetPaying();
        return 'ok';
      })
      .catch(() => 'fail');
  }
  let undoing = null;
  function backToCart() {
    if (undoing) return true;                 // кошик малюється вдруге — скасування вже йде
    const p = readPaying();
    if (!canUndo(p)) return false;
    const before = cart.slice();
    p.lines.forEach(l => { if (!cart.some(x => x.id === l.id && x.size === l.size)) cart.push(l); });
    writeCart(cart);
    undoing = undoPay(p, before).then(res => {
      if (res === 'ok') toast('Оплату не завершили — речі знову в кошику');
      return res;
    });
    return true;
  }

  /* Кнопка «Назад» зі сторінки банку. Замовлення вже створене, а браузер
     показує кошик таким, яким його лишили, — з кнопкою «Відкриваю оплату…»,
     що застигла. Тож памʼятаємо, яке замовлення пішло на оплату. Зазвичай
     його скасовує сам кошик (backToCart); а якщо браузер не знає рахунку,
     сторінка оплати не відкрилась — тоді екран, де можна спробувати ще раз. */
  const PAY_KEY = 'js_paying';
  /* Telegram після оплати відкриває магазин заново, і памʼять вкладки зникає. Тому там
     тримаємо довше, але не більше трьох годин: давнє замовлення в кошик не повертаємо. */
  const payBox = () => (inTg ? localStorage : sessionStorage);
  function readPaying() {
    try {
      const p = JSON.parse(payBox().getItem(PAY_KEY) || 'null');
      if (p && inTg && Date.now() - p.at > 3 * 3600e3) { forgetPaying(); return null; }
      return p;
    } catch (e) { return null; }
  }
  function savePaying(p) { try { payBox().setItem(PAY_KEY, JSON.stringify(p)); } catch (e) {} }
  // lines — що лежало в кошику (щоб повернути, якщо покупець скасує),
  // invoice — номер рахунку monobank: за ним бот дозволяє скасувати неоплачене
  function rememberPaying(id, ref, lines, sum) {
    const old = readPaying();
    const keep = old && old.id === id ? old : {};
    savePaying({ id: id, ref: ref, at: Date.now(), lines: lines || keep.lines || [], invoice: keep.invoice || '', sum: sum || keep.sum || 0 });
  }
  function rememberInvoice(inv) { const p = readPaying(); if (p && inv) { p.invoice = inv; savePaying(p); } }
  function forgetPaying() { try { payBox().removeItem(PAY_KEY); } catch (e) {} }
  function backFromBank() {
    const p = readPaying();
    // рахунок живе до 10 хвилин; далі замовлення однаково скасоване
    if (!p || !p.id || Date.now() - p.at > 15 * 60e3) return false;
    // рахунку браузер не знає — сторінка оплати так і не відкрилась
    payScreen(p.id, p.ref, 'broken');
    return true;
  }

  /* Форма оформлення на час вкладки: після «Назад» з оплати покупець
     бачить кошик із заповненою формою — лишається ще раз натиснути
     «Оформити». Лише sessionStorage: закрив вкладку — забулося. */
  const FORM_KEY = 'js_co_form';
  function readForm() { try { return JSON.parse(sessionStorage.getItem(FORM_KEY) || 'null') || {}; } catch (e) { return {}; } }
  function keepForm(f) { try { sessionStorage.setItem(FORM_KEY, JSON.stringify(f)); } catch (e) {} }

  // Повернення з банку: koshyk?paid=<номер>&o=<id>. Відповідь банку
  // доходить до нас за кілька секунд, тому питаємо кілька разів.
  function payReturn() {
    const q = new URL(location.href).searchParams;
    const ref = q.get('paid'), id = Number(q.get('o'));
    if (!ref || !id || !window.JS_FN) return false;
    payScreen(id, ref, 'check');
    const mine = readPaying();
    const known = canUndo(mine) && mine.id === id;     // цей браузер знає, що лежало в кошику
    // не оплатили — у кошик (речі поверне й замовлення скасує backToCart)
    const notPaid = () => {
      if (known) { location.replace(location.pathname); return; }
      forgetPaying();
      payScreen(id, ref, 'cancelled');
    };
    let tries = 0;
    const again = () => setTimeout(ask, tries < 10 ? 1200 : 3000);
    const ask = () => fetch(JS_FN + '?paystate=' + id + '&ref=' + encodeURIComponent(ref))
      .then(r => r.json())
      .then(r => {
        tries++;
        if (r && r.ok && r.state === 'paid') { forgetPaying(); payScreen(id, ref, 'paid'); return; }
        /* unpaid — бот спитав monobank: рахунок відкривали, але не платили.
           failed, refunded, скасоване чи замовлення взагалі немає — теж не оплачено. */
        if (!r || !r.ok || r.state === 'unpaid' || r.state === 'failed' || r.state === 'refunded' || r.status === 'cancelled') { notPaid(); return; }
        // банк ще обробляє: питаємо далі, а за хвилину-півтори просто кажемо, що чекаємо банк
        if (tries < 40) again(); else payScreen(id, ref, 'slow');
      })
      .catch(() => { if (++tries < 10) again(); else if (known) notPaid(); else payScreen(id, ref, 'slow'); });
    ask();
    return true;
  }

  function checkout() {
    // «Назад» зі сторінки банку: браузер або дістає сторінку з памʼяті (persisted),
    // або вантажить її заново з позначкою back_forward
    // із памʼяті браузер дістає сторінку з застиглою кнопкою — малюємо її наново
    addEventListener('pageshow', e => { if (e.persisted && $('#co') && readPaying()) location.reload(); });
    /* Неоплачене замовлення — речі одразу знову в кошику (і до нового, якщо
       людина вже щось поклала), а замовлення скасовується тим часом. */
    if (!new URL(location.href).searchParams.get('paid') && !backToCart() && !cart.length && backFromBank()) return;
    if (payReturn()) return;
    /* ---------- резерв на час оформлення ----------
       Поки покупець заповнює форму, його позиції відкладені в базі:
       інакше двоє можуть купити останню одиницю. Якщо оформлення так
       і не сталось, база сама поверне товар у продаж через 15 хвилин. */
    const TOKEN_KEY = 'js_cart_token';
    const token = () => {
      let t = '';
      try { t = localStorage.getItem(TOKEN_KEY) || ''; } catch (e) {}
      if (!/^[0-9a-f-]{36}$/i.test(t)) {
        t = (self.crypto && crypto.randomUUID) ? crypto.randomUUID()
          : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
            const r = Math.random() * 16 | 0;
            return (c === 'x' ? r : (r & 3 | 8)).toString(16);
          });
        try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {}
      }
      return t;
    };

    // позиції у вигляді, зрозумілому базі: номер товару й розмір так,
    // як він записаний на складі
    const orderLines = () => cart.map(l => {
      const p = cartItem(l.id);
      if (!p || !p.itemId) return null;
      return {
        item_id: p.itemId,
        size: dbSize(p, l.size),
        color: '',
        qty: l.qty,
        title: (p.brand ? p.brand + ' ' : '') + p.name,
        price: priceOf(p, l.size)
      };
    }).filter(Boolean);

    let holdTimer = 0;
    let holdTries = 0;
    let sending = false;
    /* Кошик нічого не притримує — лише перевіряє наявність. Річ, яку людина
       просто поклала в кошик, ще ніхто не купив, тож іншим її не ховаємо.
       Забирає той, хто першим натисне «Оформити»: тоді база перевіряє
       й списує річ одним кроком і двічі не продасть. А тут — лише чесно
       сказати, якщо річ уже справді замовили. */
    function hold() {
      const db = window.JS_DB;
      const lines = orderLines();
      if (!db || !lines.length || !db.stockOf) return;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        const ids = lines.map(l => l.item_id).filter((v, i, a) => a.indexOf(v) === i);
        // поки скасовується неоплачене замовлення, річ ще в ньому — чекаємо, інакше «Упс» на свою ж річ
        Promise.resolve(undoing)
          .then(() => Promise.all(ids.map(id => db.stockOf(id))))
          .then(lists => {
            const rows = [].concat.apply([], lists.filter(Array.isArray));
            const short = [];
            lines.forEach(l => {
              const r = rows.find(x => x.item_id === l.item_id && x.size === l.size && (x.color || '') === (l.color || ''));
              if (!r) return;
              const free = Math.max(0, (Number(r.qty) || 0) - (Number(r.reserved) || 0));
              if (free < l.qty) short.push({ item_id: l.item_id, size: r.size, left: free });
            });
            if (!short.length) { holdTries = 0; return; }
            if (holdTries++ < 3) applyShort(short);
          })
          .catch(() => {});
      }, 350);
    }
    const unhold = keep => {
      const db = window.JS_DB;
      if (db) db.rpc('stock_unhold', { p_token: token() }, keep).catch(() => {});
    };

    /* База сказала, чого не вистачає — приводимо кошик до того,
       що справді лежить на складі, і кажемо про це покупцю. */
    const dropCache = () => { try { localStorage.removeItem('js_shop_' + (window.JS_DB ? JS_DB.id : '')); } catch (e) {} };

    function applyShort(short) {
      dropCache();                    // залишки в браузері застаріли — наступна сторінка візьме свіжі
      const gone = [], less = [];
      (short || []).forEach(s => {
        // і серед тих, що вже зникли з каталогу: саме їх найчастіше й забирають
        const p = PRODUCTS.find(x => x.itemId === Number(s.item_id)) || GONE.find(x => x.itemId === Number(s.item_id));
        if (!p) return;
        const size = tidySize(s.size) || '';
        const left = Math.max(0, Number(s.left) || 0);
        if (p.stk) p.stk[size] = left;
        for (let i = cart.length - 1; i >= 0; i--) {
          const l = cart[i];
          if (l.id !== p.id || l.size !== size) continue;
          if (left === 0) { cart.splice(i, 1); gone.push({ p: p, size: size }); }
          else if (l.qty > left) { l.qty = left; less.push({ p: p, size: size, left: left }); }
        }
      });
      writeCart(cart);
      paint();
      if (gone.length || less.length) taken(gone, less);
      hold();
    }

    /* Річ забрав хтось інший, поки людина оформлювала. Не короткий напис
       знизу, який не встигаєш прочитати, а вікно по центру: що саме
       забрали — і кнопка «Зрозуміло». */
    function taken(gone, less) {
      const title = gone.length ? 'Упс, не встигли' : 'Лишилось менше';
      const lead = gone.length && less.length
        ? 'Поки ви оформлювали, частину речей щойно замовив інший покупець. Кошик ми вже поправили.'
        : gone.length
          ? (gone.length > 1 ? 'Ці речі щойно замовив інший покупець. Ми прибрали їх із кошика.'
                             : 'Цю річ щойно замовив інший покупець. Ми прибрали її з кошика.')
          : 'Цих речей лишилось менше, ніж у кошику, — кількість зменшили.';
      const row = (x, note) => `<li><b>${esc((x.p.brand ? x.p.brand + ' ' : '') + x.p.name)}${x.size ? ', ' + esc(x.size) : ''}</b><span>${note}</span></li>`;
      modal('md--alert', `
        <h2 class="dsp h-md">${title}</h2>
        <p class="md__lead">${lead}</p>
        <ul class="alert__list">${gone.map(x => row(x, 'забрали')).join('')}${less.map(x => row(x, 'лишилось ' + x.left)).join('')}</ul>
        <button class="btn btn--wide" type="button" data-x>Зрозуміло</button>`);
      const ok = $('#md .btn');
      if (ok) ok.focus();
    }

    const saved = readForm();
    const form = Object.assign({
      dlv: 'np_branch', pay: 'cod', agree: false,
      area: '', cityRef: '', cityName: '', brRef: '', brName: '',
      name: '', tel: '', note: '',
      promo: null                  // застосований промокод: {code, kind, value, discount, total, sub}
    }, saved);
    const isNP = () => form.dlv.indexOf('np_') === 0;
    /* Місто й відділення — то поле (курʼєр), то список (відділення,
       поштомат). У списку немає .value, тож назву беремо з form. */
    const fieldText = (sel, keep) => {
      const el = $(sel);
      return ((el && el.tagName === 'INPUT') ? el.value : keep || '').trim();
    };
    const cityText = () => fieldText('#fCity', form.cityName);
    const brText = () => fieldText('#fBr', form.brName);

    /* Оплата карткою: питаємо функцію, чи підключено банк. Якщо це тестові
       ключі, прямо при способі оплати написано, що гроші не списуються, —
       щоб ніхто не подумав, що заплатив насправді. */
    let payOn = false, payTouched = 'pay' in saved, paySandbox = false;   // спосіб, який людина вже обирала, не перебиваємо
    if (window.JS_FN && window.JS_DB && JS_DB.id) {
      fetch(JS_FN + '?payon=' + JS_DB.id).then(r => r.json()).then(r => {
        payOn = !!(r && r.online);
        paySandbox = !!(r && r.sandbox);
        if (!payOn || !$('#pay')) return;
        if (!payTouched) form.pay = 'online';
        payOpts(); totals();
      }).catch(() => {});
    }
    const isBranch = () => form.dlv === 'np_branch' || form.dlv === 'np_postomat';

    /* Плашка акції над речами: що в подарунок або скільки ще додати */
    function dealBox() {
      const box = $('#dealBox'), d = deal();
      if (!box) return;
      box.hidden = !d;
      if (!d) { box.innerHTML = ''; return; }
      box.innerHTML = `<b>${esc(d.code)}</b><span>${dealSay(d)}${cartGift()
        ? `<small>Якщо повернете частину речей, ті, що лишились, рахуємо за звичайною ціною. Обміну розміру це не стосується.</small>` : ''}</span>`;
    }

    function lines() {
      const g = cartGift();
      return cart.map((l, i) => {
        const p = cartItem(l.id), one = priceOf(p, l.size), gift = g ? g.gifts[i] : 0;
        return `<div class="line">
          ${plate(p, { meta: false, tag: false })}
          <div class="line__b">
            <div class="line__t">
              <div><h3><a href="${prodUrl(p)}">${esc(p.brand)} ${esc(p.name)}</a></h3>
                <p class="line__m">Розмір ${esc(l.size)} · ${sku(p)}</p></div>
              <span class="line__p">${gift ? `<s>${money(one * l.qty)}</s> <em>${money(one * (l.qty - gift))}</em>` : money(one * l.qty)}</span>
            </div>
            <div class="line__f">
              <div class="qty">
                <button type="button" data-q="-" data-i="${i}" aria-label="Менше">${icon('minus')}</button>
                <span>${l.qty}</span>
                <button type="button" data-q="+" data-i="${i}" aria-label="Більше">${icon('plus')}</button>
              </div>
              <button type="button" class="line__x" data-del="${i}">Прибрати</button>
            </div>
          </div>
        </div>`;
      }).join('');
    }

    function paint() {
      const wrap = $('#co');
      if (!cart.length) {
        wrap.innerHTML = `<div class="empty">
          <p class="dsp h-md">Кошик порожній</p>
          <p>Оберіть щось у каталозі — усе, що є в наявності, їде Новою Поштою наступного дня.</p>
          <div class="done__cta"><a class="btn" href="katalog">У каталог ${icon('arrow')}</a></div></div>`;
        return;
      }
      if (!gaCheckout) {
        gaCheckout = true;
        const items = cart.map(l => { const it = cartItem(l.id); return it && gaItem(it, l.size, l.qty); }).filter(Boolean);
        gaEvent('begin_checkout', { currency: 'UAH', value: Math.round(cartSum()), items });
      }
      wrap.innerHTML = `
        <div class="dealc" id="dealBox" hidden></div>
        <div id="lines">${lines()}</div>

        <form class="co2" id="ord" novalidate>
          <h2 class="co2__h">Оформлення замовлення</h2>
          <div class="co2__g">
            <section class="co2__c">
              <h3>Дані покупця</h3>
              <div class="f"><label for="fName">Прізвище, імʼя та по батькові</label><input id="fName" autocomplete="name" placeholder="Як у документах: Шевченко Тарас" value="${esc(form.name)}"><p class="fmsg"></p></div>
              <div class="f"><label for="fTel">Телефон</label><input id="fTel" inputmode="tel" autocomplete="tel" value="${esc(form.tel || '+380 ')}"><p class="fmsg"></p></div>
              <div class="f"><label for="fNote">Коментар до замовлення</label><input id="fNote" placeholder="Необовʼязково" value="${esc(form.note)}"></div>
            </section>

            <section class="co2__c">
              <h3>Доставка</h3>
              <div class="f">
                <label for="fDlv">Спосіб доставки</label>
                <div id="fDlv"></div>
              </div>
              <div id="npFields"></div>
            </section>

            <section class="co2__c">
              <h3>Оплата</h3>
              <div class="pays" id="pay"></div>
              <div class="f promo" id="promoBox"></div>
              <p class="co2__note" id="sNote"></p>
            </section>
          </div>
        </form>

        <div class="co2__foot">
          <div class="co2__tot">
            <span>Товари, ${cartCount()} шт.<b id="sSub"></b></span>
            <span id="sDiscRow" hidden><span id="sDiscN">Знижка</span><b id="sDisc"></b></span>
            <span>Доставка<b id="sDlv"></b></span>
            <span class="co2__big">До сплати<b id="sTot"></b></span>
          </div>
          <label class="agree" id="agreeBox">
            <input type="checkbox" id="fAgree"${form.agree ? ' checked' : ''}>
            <span>Погоджуюсь з умовами <a href="oferta" target="_blank">публічної оферти</a> та <a href="polityka" target="_blank">політикою конфіденційності</a></span>
          </label>
          <button class="btn" type="submit" form="ord">Оформити замовлення ${icon('arrow')}</button>
        </div>`;

      $('#fAgree').addEventListener('change', e => {
        form.agree = e.target.checked;
        if (form.agree) $('#agreeBox').classList.remove('agree--ask');
      });
      // імʼя, телефон і коментар не губляться, коли кошик перемальовується
      [['#fName', 'name'], ['#fTel', 'tel'], ['#fNote', 'note']].forEach(([sel, k]) => {
        $(sel).addEventListener('input', e => { form[k] = e.target.value; keepForm(form); });
      });

      $('#lines').addEventListener('click', e => {
        const q = e.target.closest('[data-q]'), d = e.target.closest('[data-del]');
        if (q) {
          const i = +q.dataset.i;
          cart[i].qty += q.dataset.q === '+' ? 1 : -1;
          if (cart[i].qty < 1) cart.splice(i, 1);
          writeCart(cart); paint(); hold();
        } else if (d) {
          cart.splice(+d.dataset.del, 1);
          writeCart(cart); paint(); hold();
        }
      });
      addEventListener('pagehide', () => unhold(true), { once: true });
      dropdown($('#fDlv'), {
        items: DLV.map(d => ({ v: d.id, t: d.n, s: d.d })),
        value: form.dlv,
        onPick: it => {
          // інший спосіб — інше місце: старе відділення не має поїхати в замовлення як поштомат
          if (it.v !== form.dlv) { form.brRef = ''; form.brName = ''; }
          form.dlv = it.v; npFields(); payOpts(); totals();
        },
      });
      $('#ord').addEventListener('submit', submit);
      promoBox();
      npFields(); payOpts(); totals();
      hold();
    }

    function npFields() {
      const box = $('#npFields');
      if (form.dlv === 'pickup') {
        box.innerHTML = `<p class="co2__note">${esc(CFG.pickup)}. Напишемо, щойно замовлення буде готове.</p>`;
        return;
      }
      const label = form.dlv === 'np_postomat' ? 'Поштомат' : form.dlv === 'np_courier' ? 'Адреса доставки' : 'Відділення';
      box.innerHTML = `
        ${isBranch() ? '<div class="f"><label>Область</label><div id="fArea"></div><p class="fmsg"></p></div>' : ''}
        <div class="f"><label>Місто</label>${form.dlv === 'np_courier'
            ? '<input id="fCity" autocomplete="off" placeholder="Почніть вводити назву">'
            : '<div id="fCity"></div>'}<p class="fmsg"></p></div>
        <div class="f"><label>${label}</label>${isBranch()
            ? '<div id="fBr"></div>'
            : '<input id="fBr" autocomplete="off" placeholder="Вулиця, будинок, квартира">'}<p class="fmsg"></p>
          <p class="fhint" id="brHint"></p></div>`;

      const city = $('#fCity'), br = $('#fBr');
      if (city.tagName === 'INPUT') {
        city.value = form.cityName;
        city.addEventListener('input', () => {
          if (city.value.trim() !== form.cityName) { form.cityRef = ''; form.cityName = ''; form.brRef = ''; form.brName = ''; if (br.tagName === 'INPUT') br.value = ''; }
        });
      }
      if (br.tagName === 'INPUT') {
        br.value = form.brName;
        br.addEventListener('input', () => { if (br.value.trim() !== form.brName) { form.brRef = ''; form.brName = br.value.trim(); } });
      }

      const hint = $('#brHint');
      const setHint = () => {
        hint.textContent = npDown
          ? 'Нова Пошта не відповідає — впишіть дані вручну, ми перевіримо при підтвердженні.'
          : (form.dlv === 'np_courier' ? 'Підʼїзд і поверх вкажіть у коментарі.' : 'Оберіть зі списку — так дані збігатимуться з накладною.');
      };
      setHint();

      /* Місто й відділення — списками, як і спосіб доставки. Весь перелік
         Нової Пошти вантажимо раз, далі пошук іде без мережі. */
      let brPick = null, cityPick = null;
      const area = $('#fArea');
      /* Спершу область: після неї в списку міст лишається кількасот рядків
         замість одинадцяти тисяч, і однойменні села не плутаються. */
      const inArea = list => (form.area ? list.filter(c => c.a === form.area) : list);
      if (area) {
        const areaPick = dropdown(area, {
          items: [], value: form.area, search: 'Знайти область',
          placeholder: 'Оберіть область', empty: 'Такої області немає',
          onOpen: api => {
            if (api.items.length) return;
            api.busy('Завантажуємо перелік…');
            npCities().then(list => { api.items = areasOf(list); })
              .catch(() => { api.busy('Нова Пошта не відповідає'); setHint(); });
          },
          onPick: it => {
            form.area = it.v;
            form.cityRef = ''; form.cityName = ''; form.brRef = ''; form.brName = '';
            fieldBad(area, '');
            area.classList.remove('dd--ask');
            if (cityPick) { cityPick.items = []; cityPick.value = ''; cityPick.placeholder = 'Оберіть населений пункт'; }
            if (brPick) { brPick.items = []; brPick.value = ''; brPick.placeholder = 'Спершу оберіть місто'; }
          },
        });
        npCities().then(list => { areaPick.items = areasOf(list); areaPick.value = form.area; }).catch(() => {});
      }
      if (city.tagName !== 'INPUT') {
        cityPick = dropdown(city, {
          items: [], value: form.cityRef, search: 'Знайти населений пункт',
          placeholder: area && !form.area ? 'Спершу оберіть область' : 'Оберіть населений пункт',
          empty: 'Тут такого немає',
          guard: () => {
            if (!area || form.area) return true;
            toast('Спершу оберіть область');
            area.classList.remove('dd--ask');
            void area.offsetWidth;
            area.classList.add('dd--ask');
            area.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return false;
          },
          onOpen: api => {
            if (api.items.length) return;
            api.busy('Завантажуємо перелік…');
            npCities().then(list => { api.items = inArea(list); })
              .catch(() => { api.busy('Нова Пошта не відповідає'); setHint(); });
          },
          onPick: it => {
            form.cityRef = it.v; form.cityName = it.t;
            form.brRef = ''; form.brName = '';
            fieldBad(city, '');
            city.classList.remove('dd--ask');
            if (brPick) {
              brPick.items = [];
              brPick.value = '';
              brPick.placeholder = form.dlv === 'np_postomat' ? 'Оберіть поштомат' : 'Оберіть відділення';
            }
          },
        });
        npCities().then(list => {
          if (!area || form.area) cityPick.items = inArea(list);
          cityPick.value = form.cityRef;
        }).catch(() => {});
      }

      if (br.tagName !== 'INPUT') {
        /* Поки місто не обране, у полі стоїть не «Оберіть відділення», а
           причина: інакше людина тисне, бачить порожньо й не розуміє чому. */
        const brWord = form.dlv === 'np_postomat' ? 'Оберіть поштомат' : 'Оберіть відділення';
        brPick = dropdown(br, {
          items: [], value: form.brRef, text: form.brName, search: 'Номер або вулиця', bare: npBare,
          placeholder: form.cityRef ? brWord : 'Спершу оберіть місто',
          empty: 'Тут такого немає',
          guard: () => {
            if (form.cityRef) return true;
            toast('Спершу оберіть місто');
            if (city.classList) {
              city.classList.remove('dd--ask');
              void city.offsetWidth;             // щоб підказка блимнула і вдруге
              city.classList.add('dd--ask');
              city.scrollIntoView({ block: 'center', behavior: 'smooth' });
            }
            return false;
          },
          onOpen: api => {
            if (api.items.length) return;
            if (!form.cityRef) { api.busy('Спершу оберіть місто'); return; }
            api.busy('Завантажуємо перелік…');
            const ref = form.cityRef;
            const now = () => form.cityRef === ref;      // поки вантажилось, могли обрати інше місто
            npPoints(ref, form.dlv).then(list => {
              if (!now()) return;
              api.items = list;
              if (!list.length) api.busy('У цьому місті таких немає');
            }).catch(() => { if (now()) { api.busy('Нова Пошта не відповідає'); setHint(); } });
          },
          find: q => npFind(form.cityRef, form.dlv, q).catch(err => { setHint(); throw err; }),
          onPick: it => { form.brRef = it.v; form.brName = it.t; fieldBad(br, ''); },
        });
      }

      if (city.tagName === 'INPUT') autocomplete(city, {
        min: 2,
        load: q => npCall('Address', 'searchSettlements', { CityName: q, Limit: '20', Page: '1' })
          .then(d => ((d[0] && d[0].Addresses) || [])
            .filter(a => Number(a.Warehouses) > 0)
            .map(a => ({ title: a.MainDescription, sub: a.Present, value: a.Present, ref: a.DeliveryCity }))),
        pick: r => { form.cityRef = r.ref; form.cityName = r.value; city.value = r.value; fieldBad(city, ''); br.focus(); },
        onError: setHint
      });
    }

    function payOpts() {
      const av = PAY.filter(p => p.for === 'all' || (p.for === 'np' && isNP()) || (p.for === 'pickup' && form.dlv === 'pickup'));
      if (!av.some(p => p.id === form.pay)) form.pay = av[0].id;
      $('#pay').innerHTML = av.map(p => `<label class="pay">
        <input type="radio" name="pay" value="${p.id}"${p.id === form.pay ? ' checked' : ''}>
        <span><b>${esc(p.n)}</b><em>${esc(p.online && payOn && paySandbox
          ? 'Перевірка оплати: гроші не списуються — це тестовий режим'
          : p.d)}</em></span>
      </label>`).join('');
      $('#pay').onchange = e => { form.pay = e.target.value; payTouched = true; totals(); };
    }

    /* Промокод. Знижку рахує база (promo_check), вона ж ще раз — під час
       оформлення (place_order): у браузері її не підробиш. Кошик змінився —
       перевіряємо код наново, бо знижка залежить від товарів і суми. */
    const PROMO_WHY = {
      none: 'Такого промокоду немає або він уже не діє',
      expired: 'Строк дії промокоду минув',
      used: 'Цей промокод уже використали',
      sale: 'Промокод не діє на товари, що вже зі знижкою',
      deal: 'Промокод не діє разом з акцією',
      lines: 'Не вдалося перевірити промокод — спробуйте ще раз'
    };
    const promoWhy = r => r && r.reason === 'min' && r.min_sum
      ? 'Промокод діє від суми ' + money(Number(r.min_sum))
      : PROMO_WHY[r && r.reason] || PROMO_WHY.lines;
    let promoErr = '', promoSeq = 0;

    function promoBox() {
      const box = $('#promoBox');
      if (!box || !window.JS_DB) return;
      const p = form.promo, g = cartGift();
      if (g) {
        // промокод не губимо: приберуть третю річ — він знову запрацює
        box.innerHTML = `<label>Промокод</label><p class="promo__no">Діє акція ${esc(g.code)}, промокод до неї не додається.</p>`;
        return;
      }
      if (p) {
        box.innerHTML = `<label>Промокод</label>
          <div class="promo__on">
            <span><b>${esc(p.code)}</b> ${p.kind === 'pct' ? '−' + p.value + '%' : '−' + money(p.discount)} · застосовано</span>
            <button type="button" class="promo__x" id="promoX">Прибрати</button>
          </div>`;
        $('#promoX').onclick = () => { form.promo = null; promoErr = ''; keepForm(form); promoBox(); totals(); };
        return;
      }
      box.innerHTML = `<label for="promoIn">Промокод</label>
        <div class="promo__f">
          <input id="promoIn" type="text" placeholder="Якщо маєте — введіть тут" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40">
          <button type="button" class="promo__go" id="promoGo">Застосувати</button>
        </div>
        <p class="promo__err" id="promoErr" role="status">${esc(promoErr)}</p>`;
      const inp = $('#promoIn'), go = $('#promoGo');
      inp.value = form.promoTyped || '';
      inp.oninput = () => { form.promoTyped = inp.value; };
      const apply = () => { const c = inp.value.trim(); if (c) promoCheck(c); else inp.focus(); };
      go.onclick = apply;
      // Enter у полі промокоду застосовує код, а не відправляє замовлення
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); apply(); } };
    }

    async function promoCheck(code, again) {
      const db = window.JS_DB, lines = orderLines();
      if (!db || !lines.length) return;
      const seq = ++promoSeq, sub = cartSum();
      const go = $('#promoGo');
      if (go) { go.disabled = true; go.textContent = 'Перевіряю…'; }
      let r = null;
      try { r = await db.rpc('promo_check', { p_site: db.id, p_code: code, p_lines: lines }); } catch (e) { r = null; }
      if (seq !== promoSeq) return;               // поки чекали, людина вже ввела інший код
      if (r && r.ok) {
        form.promo = { code: r.code, kind: r.kind, value: Number(r.value), discount: Number(r.discount), total: Number(r.total), sub: sub };
        form.promoTyped = ''; promoErr = '';
        if (!again) toast('Промокод застосовано: −' + money(Number(r.discount)));
      } else {
        form.promo = null;
        form.promoTyped = code;
        promoErr = r ? promoWhy(r) : PROMO_WHY.lines;
      }
      keepForm(form); promoBox(); totals();
    }

    function totals() {
      const sub = cartSum();
      // кошик змінився після перевірки коду — знижка інша, питаємо базу ще раз
      const gift = cartGift();
      if (!gift && form.promo && form.promo.sub !== sub) { const c = form.promo.code; form.promo = null; promoCheck(c, true); }
      const pr = gift || form.promo;
      const pay = pr ? pr.total : sub;
      const free = CFG.freeFrom && pay > CFG.freeFrom;   // від суми вже зі знижкою; рівно поріг — ще ні, лише понад
      $('#sSub').textContent = money(pr ? pay + pr.discount : sub);
      $('#sDiscRow').hidden = !pr;
      $('#sDiscN').textContent = gift ? 'Акція ' + gift.code : 'Знижка';
      dealBox();
      $('#sDisc').textContent = pr ? '−' + money(pr.discount) : '';
      $('#sDlv').textContent = form.dlv === 'pickup' ? 'Безкоштовно' : free ? 'За наш рахунок' : 'За тарифом НП';
      $('#sTot').textContent = money(pay);
      const notes = [];
      if (isNP() && !free) notes.push('Доставку рахує Нова Пошта за своїм тарифом — оплачується при отриманні.');
      if (isNP() && free) notes.push('Сума понад ' + money(CFG.freeFrom) + ' — доставку Новою Поштою оплачуємо ми.');
      if (form.pay === 'cod') notes.push('За накладений платіж Нова Пошта бере власну комісію.');
      if (form.pay === 'online') notes.push(payOn
        ? 'Після оформлення відкриється захищена сторінка оплати monobank.'
        : 'Оплата карткою запрацює найближчим часом — поки що оберіть накладений платіж.');
      if (gift) notes.push('У замовленні й чеку знижка за акцією розподілена між усіма речами.');
      $('#sNote').textContent = notes.join(' ');
    }

    /* Нова Пошта створює ТТН лише з прізвищем та імʼям кирилицею. Одне
       слово чи латиниця — накладна не створиться, і магазину доведеться
       дзвонити покупцю. Тож просимо одразу, як у документах. */
    function nameProblem(v) {
      const words = v.trim().split(/\s+/).filter(Boolean);
      if (words.length < 2) return 'Вкажіть прізвище та імʼя — як у документах';
      if (/[a-z]/i.test(v)) return 'Українськими літерами — латиницю Нова Пошта не приймає';
      if (words.some(w => !/^[Ѐ-ӿ'ʼ’-]+$/.test(w))) return 'Лише літери, без цифр і знаків';
      return '';
    }
    // І номер лише український: на нього Нова Пошта шле SMS, з іноземним ТТН не створить
    function telProblem(v) {
      const d = v.replace(/\D/g, '');
      if ((d.length === 12 && d.indexOf('380') === 0) || (d.length === 10 && d[0] === '0')) return '';
      return d.length > 3 && d.indexOf('380') !== 0 && d[0] !== '0'
        ? 'Потрібен український номер +380 — на нього прийде SMS від Нової Пошти'
        : 'Перевірте номер: +380 і ще 9 цифр';
    }

    async function submit(e) {
      e.preventDefault();
      const name = $('#fName'), tel = $('#fTel');
      let ok = true;
      ok = fieldBad(name, form.dlv === 'pickup'
        ? (name.value.trim().length > 1 ? '' : 'Вкажіть імʼя')
        : nameProblem(name.value)) && ok;
      ok = fieldBad(tel, form.dlv === 'pickup'
        ? (tel.value.replace(/\D/g, '').length >= 11 ? '' : 'Перевірте номер телефону')
        : telProblem(tel.value)) && ok;
      if (form.dlv !== 'pickup') {
        const city = $('#fCity'), br = $('#fBr');
        ok = fieldBad(city, cityText().length > 1 ? '' : 'Вкажіть місто') && ok;
        ok = fieldBad(br, brText().length > 0 ? '' : 'Вкажіть, куди доставити') && ok;
      }
      if (!ok) {
        const bad = $('.f.bad');
        const input = bad && $('input:not([hidden])', bad);
        if (input && input.offsetParent) input.focus();
        else if (bad) bad.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      /* Без згоди з офертою договір не укладається — цього вимагає й банк */
      if (!form.agree) {
        const box = $('#agreeBox');
        box.classList.remove('agree--ask');
        void box.offsetWidth;                     // щоб підсвітка блимнула і вдруге
        box.classList.add('agree--ask');
        toast('Підтвердіть згоду з умовами оферти');
        return;
      }
      /* Оплату карткою ще не підключено — не створюємо замовлення, яке
         однаково не вийде оплатити, а просимо обрати інший спосіб. */
      if (form.pay === 'online' && !payOn) {
        toast('Оплата карткою ще налаштовується — оберіть накладений платіж');
        return;
      }

      const d = DLV.find(x => x.id === form.dlv), p = PAY.find(x => x.id === form.pay);

      /* Спершу замовлення йде в базу: там воно ще раз перевіряє залишки,
         списує товар зі складу й отримує свій номер. Бази немає або вона
         мовчить — сайт працює як раніше, просто без обліку. */
      let no = 'JS' + String(Date.now()).slice(-6);
      let saved = false;                 // замовлення в базі — його вже побачив бот
      let oid = 0, sum = 0;
      const disc = cartGift() || form.promo;   // акція або промокод — щось одне
      const db = window.JS_DB;
      const dbLines = orderLines();
      if (db && dbLines.length) {
        if (sending) return;
        sending = true;
        const btn = $('button[form=ord]');
        const label = btn ? btn.innerHTML : '';
        if (btn) { btn.disabled = true; btn.textContent = 'Оформлюю…'; }
        let res = null;
        try {
          if (undoing) await undoing;    // спершу хай скасується попереднє неоплачене — речі звідти
          // не скасувалось (не було звʼязку) — ще раз; гроші ж таки пішли — речі з кошика прибираємо
          const left = readPaying();
          if (canUndo(left)) {
            const rest = cart.filter(l => !left.lines.some(x => x.id === l.id && x.size === l.size));
            if (await undoPay(left, rest) === 'paid') { sending = false; return; }
          }
          res = await db.rpc('place_order', {
            p_site: db.id,
            p_token: token(),
            p_lines: dbLines,
            p_customer: {
              name: $('#fName').value.trim(),
              phone: $('#fTel').value.trim(),
              city: form.dlv === 'pickup' ? '' : cityText(),
              branch: form.dlv === 'pickup' ? '' : brText(),
              delivery: d.n,
              pay: p.n,
              comment: $('#fNote').value.trim(),
              /* Для накладної: внутрішні коди Нової Пошти й самі способи,
                 а не лише їхні назви — з назви ТТН не створиш. */
              dlv: form.dlv,
              payId: form.pay,
              cityRef: form.dlv === 'pickup' ? '' : (form.cityRef || ''),
              branchRef: form.dlv === 'pickup' ? '' : (form.brRef || ''),
              ...(inTg ? { from: 'Telegram' } : {})      // щоб продавець бачив, звідки замовлення
            },
            p_total: Math.round(cartSum()),
            // код лише коли застосований: без нього запит такий самий, як до промокодів
            ...(disc ? { p_promo: disc.code } : {})
          });
        } catch (err) { res = null; }
        sending = false;
        if (btn) { btn.disabled = false; btn.innerHTML = label; }
        if (res && res.ok === false && res.error === 'promo' && disc && disc.gifts) {
          // акція скінчилась, поки людина оформлювала: показуємо чесну суму, а не беремо більше мовчки
          CFG.deal = null; dropCache(); chrome(); paintCount(); paint();
          toast('Акція ' + disc.code + ' вже завершилась — перевірте суму й оформіть ще раз');
          return;
        }
        if (res && res.ok === false && res.error === 'promo') {
          // код перестав діяти, поки людина оформлювала: прибираємо, суму показуємо чесну
          form.promo = null; promoErr = promoWhy(res);
          keepForm(form); promoBox(); totals();
          toast(promoErr + ' — перевірте суму й оформіть ще раз');
          return;
        }
        if (res && res.ok === false && res.short) {
          applyShort(res.short);
          toast('Щось уже забрали — перевірте кошик');
          return;
        }
        if (res && res.ref) { no = res.ref; saved = true; oid = res.id; sum = Math.round(Number(res.total) || 0); dropCache(); }
        if (saved && oid && window.JS_TG) JS_TG.link(oid, no);   // кому слати номер ТТН
        /* Ціну рахує база за карткою товару. Якщо її змінили, поки людина
           оформлювала, кажемо чесно, скільки вийшло насправді. */
        const expect = disc ? disc.total : cartSum();
        if (saved && res.total != null && Math.round(Number(res.total)) !== Math.round(expect)) {
          toast('Ціну оновлено — до сплати ' + money(Number(res.total)));
        }
        // покупка — лише коли замовлення справді записалось у базу; сума — та, що до сплати
        if (saved) {
          gaEvent('purchase', {
            transaction_id: no, currency: 'UAH',
            value: Math.round(res.total != null ? Number(res.total) : expect),
            coupon: disc ? disc.code : undefined,
            items: cart.map(l => { const it = cartItem(l.id); return it && gaItem(it, l.size, l.qty); }).filter(Boolean)
          });
        }
      }
      const text = ['ЗАМОВЛЕННЯ ' + no, ''].concat(
        cart.map(l => { const it = cartItem(l.id); return '• ' + it.brand + ' ' + it.name + ' / ' + l.size + ' × ' + l.qty + ' — ' + Math.round(priceOf(it, l.size) * l.qty) + ' грн'; })
      ).concat([
        '', 'Сума: ' + Math.round(cartSum()) + ' грн',
        disc ? (disc.gifts ? 'Акція ' : 'Промокод ') + disc.code + ': −' + Math.round(disc.discount) + ' грн, до сплати ' + Math.round(disc.total) + ' грн' : '',
        'Доставка: ' + d.n + (form.dlv === 'pickup' ? '' : ' — ' + cityText() + ', ' + brText()),
        'Оплата: ' + p.n,
        'Отримувач: ' + $('#fName').value.trim() + ', ' + $('#fTel').value.trim(),
        $('#fNote').value.trim() ? 'Коментар: ' + $('#fNote').value.trim() : ''
      ]).filter(x => x !== '').join('\n');

      /* Розібране замовлення для бота: типи доставки НП підписані так,
         як їх називає сама НП, а коди міста й відділення вже перевірені. */
      const NP_SERVICE = { np_branch: 'WarehouseWarehouse', np_postomat: 'WarehouseWarehouse', np_courier: 'WarehouseDoors' };
      const goods = cart.map(l => {
        const it = cartItem(l.id);
        return {
          id: it.id, brand: it.brand, name: it.name, size: l.size, qty: l.qty,
          price: priceOf(it, l.size), sum: Math.round(priceOf(it, l.size) * l.qty),
          weight: Number(it.weight) || Number(CFG.weightDefault) || 0.5
        };
      });
      send(text, 'order', {
        no: no,
        sum: Math.round(cartSum()),
        weight: Math.round(goods.reduce((s, g) => s + g.weight * g.qty, 0) * 100) / 100,
        seats: goods.reduce((s, g) => s + g.qty, 0),
        items: goods,
        delivery: {
          method: form.dlv,
          name: d.n,
          service: NP_SERVICE[form.dlv] || '',
          city: form.dlv === 'pickup' ? '' : cityText(),
          cityRef: form.cityRef || '',
          branch: form.dlv === 'pickup' ? '' : brText(),
          branchRef: form.brRef || ''
        },
        payment: { id: form.pay, name: p.n, cod: form.pay === 'cod' },
        buyer: {
          name: $('#fName').value.trim(),
          phone: $('#fTel').value.trim(),
          note: $('#fNote').value.trim()
        }
      });
      const ordered = cart.slice();   // для «скасувати й повернутись у кошик»
      cart = []; writeCart(cart);
      form.promo = null; form.promoTyped = ''; keepForm(form);   // код — на одне замовлення

      /* Карткою: одразу на сторінку оплати. Якщо вона не відкрилась —
         показуємо екран, з якого можна спробувати ще раз. */
      if (saved && oid && form.pay === 'online') {
        const btn = $('button[form=ord]');
        if (btn) { btn.disabled = true; btn.textContent = 'Відкриваю оплату…'; }
        rememberPaying(oid, no, ordered, sum);
        form.name = $('#fName').value; form.tel = $('#fTel').value; form.note = $('#fNote').value;
        keepForm(form);                 // «Назад» з банку поверне кошик із заповненою формою
        payGo(oid, no).catch(() => payScreen(oid, no, 'broken'));
        return;
      }

      /* Замовлення в базі — магазин уже отримав його в Telegram, і покупцеві
         нічого пересилати не треба. Лише коли база не відповіла, лишається
         старий шлях: скопіювати текст і надіслати самому. */
      $('#co').outerHTML = `<div class="done" id="done">
        <div class="done__ok">${icon('check')}</div>
        <h1 class="dsp h-md">Замовлення прийнято</h1>
        ${saved ? `
        <p class="lead" style="max-width:46ch;margin:0 auto">Замовлення вже в нас. Незабаром звʼяжемося з вами за номером ${esc($('#fTel').value.trim())}, щоб підтвердити наявність і відправку.</p>
        <p class="done__code">Номер ${no}</p>
        ${inTg ? '<p class="fhint" id="tgNote" style="margin-bottom:14px"></p>' : ''}
        <div class="done__cta">
          <a class="btn" href="katalog">Повернутися в каталог ${icon('arrow')}</a>
        </div>` : `
        <p class="lead" style="max-width:46ch;margin:0 auto">Текст замовлення вже у вашому буфері обміну. Надішліть його нам у Telegram або Instagram — підтвердимо наявність і надішлемо реквізити.</p>
        <p class="done__code">Номер ${no}</p>
        <div class="done__cta">
          <a class="btn" href="${esc(CFG.tg)}" target="_blank" rel="noopener">Написати в Telegram ${icon('arrow')}</a>
          <a class="btn btn--gh" href="${esc(CFG.ig)}" target="_blank" rel="noopener">Instagram</a>
        </div>
        <p class="fhint" style="margin-top:22px">Не скопіювалося? <button type="button" class="line__x" id="again">Скопіювати ще раз</button></p>`}
      </div>`;
      if (saved) tgNote();
      const again = $('#again');
      if (again) again.addEventListener('click', () => { send(text, 'order'); toast('Скопійовано'); });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    paint();
  }

  /* ===========================================================
     ВІДСТЕЖЕННЯ ПОСИЛКИ (сторінка доставки)
     =========================================================== */
  function contacts() {
    blocks('#conBlocks', CONTACTS);
  }

  function delivery() {
    blocks('#dlvBlocks', DELIVERY);
    blocks('#payBlocks', PAYMENT);
    /* Повернули частину акційного замовлення — решта за звичайною ціною (Віталій, 23.12.2026).
       Видно й місяць після акції: речі ще можуть повертати. */
    const d = CFG.deal, t = Date.now();
    const rule = d && t >= d.from && t < d.to + 30 * 864e5 ? [{
      t: 'Якщо купували за акцією ' + d.code,
      d: 'Повертаєте частину речей — акцію перераховуємо: ті, що лишились у вас, рахуємо за звичайною ціною, а різницю повертаємо.',
      list: (d.every === 3 ? ['Приклад: речі по 7 000, 4 500 і 2 000 грн, сплачено 11 500 грн. Повернули річ за 4 500 — у вас лишилось на 9 000, повертаємо 2 500 грн'] : [])
        .concat('Повертаєте все — повертаємо всю сплачену суму', 'Обміну на інший розмір це не стосується')
    }] : [];
    blocks('#retBlocks', RETURNS.concat(rule));
  }

  /* Відстеження посилки — окрема сторінка, кнопка на неї є в шапці */
  function parcel() {
    const btn = $('#trkGo'), inp = $('#trkNo'), out = $('#trkOut');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const n = inp.value.replace(/\D/g, '');
      if (n.length < 10) { out.innerHTML = 'Номер накладної — 14 цифр.'; return; }
      out.innerHTML = 'Питаємо Нову Пошту…';
      npCall('TrackingDocument', 'getStatusDocuments', { Documents: [{ DocumentNumber: n }] })
        .then(d => {
          const r = d[0];
          if (!r || !r.Status) { out.innerHTML = 'Такої накладної не знайшли. Перевірте номер.'; return; }
          out.innerHTML = `<b>${esc(r.Status)}</b>` +
            (r.WarehouseRecipient ? '<br>Відділення отримувача: ' + esc(r.WarehouseRecipient) : '') +
            (r.ActualDeliveryDate ? '<br>Доставлено: ' + esc(r.ActualDeliveryDate) : '') +
            (r.DocumentCost ? '<br>Вартість доставки: ' + esc(r.DocumentCost) + ' грн' : '');
        })
        .catch(() => {
          out.innerHTML = `Не вдалося звʼязатися з Новою Поштою. Перевірити можна <a class="lnk" href="https://novaposhta.ua/tracking/?cargo_number=${encodeURIComponent(n)}" target="_blank" rel="noopener">на сайті НП ${icon('arrow')}</a>`;
        });
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') btn.click(); });
  }

  /* ---------- запуск ---------- */
  /* Довести щойно отримані товари до вигляду, з яким працює сайт */
  // Товари, прибрані з каталогу (продані чи без фото) — лише для прямих посилань
  const GONE = [];
  /* Річ у кошику шукаємо й серед тимчасово відсутніх. Останню одиницю
     притримує сам покупець, поки відкритий його кошик, або вона пішла в його
     ж неоплачене замовлення — тоді на інших сторінках річ рахується
     «немає» і раніше мовчки вилітала з кошика. Тепер лишається, а кошик
     сам покаже, чи її можна купити. */
  const cartItem = id => byId(id) || GONE.find(x => String(x.id) === String(id));

  function prep() {
    PRODUCTS.forEach(p => { p.sizes = tidySizes(p.sizes); p.brand = tidyBrand(p.brand); });
    stockIn(window.JS_STOCK_ROWS);
    /* Головне фото могли не заповнити, а «Ще фото» є — тоді перше з них
       стає головним, решта лишаються додатковими. */
    PRODUCTS.forEach(p => {
      p.pics = Array.isArray(p.pics) ? p.pics.filter(Boolean) : [];
      if (!p.img && p.pics.length) { p.img = p.pics[0]; p.pics = p.pics.slice(1); }
    });
    /* На сайті лише те, що можна купити зараз. Продали останню одиницю —
       річ зникає з каталогу, пошуку й підбірок; довезли й внесли в «Склад» —
       зʼявляється знову. Позиції «під запит» теж не показуємо: їх
       замовляють в особистих. */
    // Товари без фото теж показуємо — з заглушкою «фото згодом». Власник
    // вирішив: річ, що лежить на складі, має продаватись, навіть поки
    // знімок не знайшли.
    const live = PRODUCTS.filter(p => p.stock !== false && !outOfStock(p));
    /* Прибрані з каталогу лишаємо осторонь: за прямим посиланням —
       з повідомлення в Telegram, із закладки, з Instagram — сторінка
       товару має відкритись і чесно сказати «немає», а не «такої
       позиції немає». У каталозі, пошуку й підбірках їх однаково немає. */
    const off = PRODUCTS.filter(p => live.indexOf(p) < 0);
    if (off.length) PRODUCTS.splice(0, PRODUCTS.length, ...live);
    /* Список поповнюємо, а не перезаписуємо: наступного разу сюди зайдуть
       уже відфільтровані товари, прибирати буде нічого — і запис пропав би. */
    off.forEach(p => {
      const i = GONE.findIndex(x => x.id === p.id);
      if (i < 0) GONE.push(p); else GONE[i] = p;
    });
    /* Кошик звіряємо з каталогом лише тоді, коли каталог справді є. Поки
       він їде, список товарів порожній, і звірка викинула б усе, що людина
       поклала, — оформлення показувало порожнечу. Тому щоразу беремо кошик
       наново зі сховища: там він цілий. */
    cart = readCart();
    if (PRODUCTS.length) cart = cart.filter(l => cartItem(l.id));
  }

  /* ---------- місце на сторінці після «Оновити» й «Назад» ----------
     Браузер сам вертає прокрутку, але робить це, поки сторінка ще коротка
     (товари малює скрипт, каталог — порціями), і людина опинялась у
     підвалі. Тож тримаємо місце самі: запамʼятовуємо, де людина була,
     і після «Оновити» чи «Назад» вертаємо туди, щойно сторінка
     домалювалась (каталог за потреби довантажує порції — JS_MORE).
     Так само — коли з товару повертаються в той самий каталог чи розділ
     посиланням («Каталог» у меню, розділ у «хлібних крихтах»): людина
     хоче туди, де гортала, а не на початок (Віталій, 08.12.2026).
     Інший новий перехід за посиланням відкривається, як завжди, згори. */
  try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) {}
  const scrollKey = () => 'js_scroll:' + location.pathname + location.search;
  /* Крім пікселів памʼятаємо товар, на якому людина зупинилась (перша плитка
     каталогу під шапкою), і його відступ від верху екрана. На телефоні банер і
     розпродаж над каталогом догружаються пізніше й зсувають сторінку — тоді
     вертаємо саме до цього товару, а не на старі пікселі. «y|час|товар|відступ» */
  const topCard = () => {
    const hdr = $('#hdr'), top = hdr ? hdr.getBoundingClientRect().bottom : 0;
    const g = document.getElementById('grid');
    if (!g) return ['', 0];
    // у плитці два посилання на товар (фото й назва) — міряємо саму плитку
    for (const a of g.querySelectorAll('a[href^="p/"]')) {
      const r = (a.closest('article') || a).getBoundingClientRect();
      if (r.bottom > top + 1) return [a.getAttribute('href') || '', Math.round(r.top)];
    }
    return ['', 0];
  };
  let restoreY = -1, restoreHref = '', restoreOff = 0, restoreUntil = 0, restoring = false, settleUntil = 0;
  // поки місце ще не повернули, нічого не записуємо — інакше старе місце затреться верхом сторінки
  const pending = () => restoreY >= 0 || settleUntil > 0;
  const keepScroll = () => {
    if (pending()) return;
    try {
      const [h, off] = scrollY > 0 ? topCard() : ['', 0];
      sessionStorage.setItem(scrollKey(), [Math.round(scrollY), Date.now(), h, off].join('|'));
    } catch (e) {}
  };
  let scrollT = 0;
  addEventListener('scroll', () => { clearTimeout(scrollT); scrollT = setTimeout(keepScroll, 150); }, { passive: true });
  addEventListener('pagehide', keepScroll);
  const readSaved = () => {
    try {
      const [y, t, h, off] = (sessionStorage.getItem(scrollKey()) || '').split('|');
      return { y: Number(y) || 0, t: Number(t) || 0, h: h || '', off: Number(off) || 0 };
    } catch (e) { return { y: 0, t: 0, h: '', off: 0 }; }
  };
  const navType = (() => { try { const n = performance.getEntriesByType('navigation')[0]; return n ? n.type : ''; } catch (e) { return ''; } })();
  // звідки прийшли (лише з цього ж сайту) і які сторінки — списки, а які — товар
  const refPath = (() => { try { const r = new URL(document.referrer); return r.origin === location.origin ? r.pathname : ''; } catch (e) { return ''; } })();
  const isListPath = p => /^\/(katalog(\.html)?|c\/[^/]+\/?(index\.html)?)$/.test(p);
  const isProductPath = p => /^\/(p\/|tovar)/.test(p);
  const backToList = navType === 'navigate' && isProductPath(refPath) && isListPath(location.pathname);
  if (navType === 'reload' || navType === 'back_forward' || backToList) {
    const s = readSaved();
    // посиланням — лише якщо гортали тут нещодавно (за годину), інакше як новий вхід — згори
    if (s.y > 0 && !(backToList && !(Date.now() - s.t < 3600e3))) { restoreY = s.y; restoreHref = s.h; restoreOff = s.off; }
  }
  /* Людина сама гортає — більше не втручаємось. Саме гортання, а не дотик:
     на телефоні палець торкається екрана й тоді, коли сторінка ще вантажиться,
     і через це «Назад» вертав на початок (Ярослав, 09.12.2026). */
  const stopRestore = () => { restoreY = -1; settleUntil = 0; };
  ['wheel', 'touchmove', 'keydown'].forEach(ev => addEventListener(ev, stopRestore, { passive: true }));
  addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') stopRestore(); }, { passive: true });
  // де має бути верх екрана: біля запамʼятованого товару; null — його ще не домальовано
  const targetY = () => {
    if (!restoreHref) return restoreY;
    const g = document.getElementById('grid');
    const a = g && $$('a[href^="p/"]', g).find(x => x.getAttribute('href') === restoreHref);
    return a ? Math.max(0, Math.round((a.closest('article') || a).getBoundingClientRect().top + scrollY - restoreOff)) : null;
  };
  // ще 2,5 с після повернення підрівнюємо: фото над каталогом можуть догрузитись і зсунути сторінку
  function settle() {
    settleUntil = Date.now() + 2500;
    const tick = () => {
      if (!settleUntil || Date.now() > settleUntil) { settleUntil = 0; return; }
      const y = targetY();
      if (y !== null && Math.abs(y - scrollY) > 4) scrollTo(0, y);
      setTimeout(tick, 200);
    };
    setTimeout(tick, 200);
  }
  function restoreScroll() {
    if (restoring || restoreY < 0) return;
    restoring = true;
    // час рахуємо від моменту, коли каталог намальовано, а не від початку завантаження:
    // на повільному мобільному інтернеті дані приходять за кілька секунд
    restoreUntil = Date.now() + 8000;
    let byPixels = !restoreHref;
    const step = () => {
      if (restoreY < 0 || Date.now() > restoreUntil) { restoreY = -1; restoring = false; return; }
      let y = byPixels ? restoreY : targetY();
      if (y === null) {
        // товару ще немає на сторінці — домальовуємо порцію каталогу
        if (window.JS_MORE && window.JS_MORE()) { setTimeout(step, 16); return; }
        byPixels = true; y = restoreY;   // товару вже немає (продали) — вертаємо за пікселями
      }
      const maxY = document.documentElement.scrollHeight - innerHeight;
      if (maxY >= y - 2) {
        scrollTo(0, y);
        restoreY = -1; restoring = false;
        if (!byPixels) settle(); else settleUntil = 0;
        return;
      }
      // сторінка ще коротша, ніж треба: каталог домальовує наступну порцію
      if (window.JS_MORE && window.JS_MORE()) setTimeout(step, 16);
      else setTimeout(step, 120);
    };
    step();
  }
  // Браузер віддав сторінку з памʼяті (без перезавантаження), але скинув її нагору —
  // вертаємо так само. Якщо місце збереглось само, нічого не робимо.
  addEventListener('pageshow', e => {
    if (!e.persisted || scrollY > 4) return;
    const s = readSaved();
    if (s.y > 0) { restoreY = s.y; restoreHref = s.h; restoreOff = s.off; restoreScroll(); }
  });

  /* «Назад» часто дістає сторінку з памʼяті браузера такою, якою її лишили:
     поклав річ, повернувся в каталог — а кошик угорі порожній. Те саме в
     сусідній вкладці. Тож звіряємо кошик зі сховищем і оновлюємо лічильник. */
  function syncCart() {
    const now = readCart();
    if (JSON.stringify(now) === JSON.stringify(cart)) return;
    if (page === 'koshyk') { location.reload(); return; }   // там і рядки, і суми, і резерв
    cart = PRODUCTS.length ? now.filter(l => cartItem(l.id)) : now;
    paintCount();
  }
  addEventListener('pageshow', e => {
    if (!e.persisted) return;
    if ($('#md.md--cart')) closeModal();
    syncCart();
  });
  addEventListener('storage', e => { if (e.key === CART_KEY && page !== 'koshyk') syncCart(); });

  function boot() {
    /* Спершу знімаємо таймери й слухачі від минулого малювання, і лише
       потім вішаємо нові. Навпаки не можна: chrome() чіпляє клік по
       документу, і прибирання всередині draw() зносило його одразу. */
    release();
    prep();
    paintCount();
    heads();
    chrome();
    const draw = () => {
      SHOWN = PRODUCTS.filter(audOk);
      try {
        if (page === 'index') home();
        else if (page === 'katalog') shop('#shop');
        else if (page === 'tovar') product();
        else if (page === 'koshyk') checkout();
        else if (page === 'dostavka') delivery();
        else if (page === 'posylka') parcel();
        else if (page === 'oferta') doc('oferta_text');
        else if (page === 'polityka') doc('policy_text');
        else if (page === 'kontakty') contacts();
      } catch (err) {
        console.error(err);
      }
    };
    /* Каталог міг не встигнути приїхати до першого малювання. Щойно
       приїде — малюємо ще раз, інакше сторінка так і лишиться порожньою. */
    window.JS_REDRAW = () => { release(); prep(); paintCount(); heads(); chrome(); draw(); };
    /* Підготувати свіжі дані без перемальовки — див. take() у platform.js */
    window.JS_PREP = prep;

    /* Питаємо «що показувати» лише там, де людина розглядає вітрину. На
       товар приходять за посиланням з Instagram, а з товару — у кошик; і
       ставити це питання перед оплатою означає заважати купити. */
    const browse = page === 'index' || page === 'katalog';
    if (!aud && browse) askAud(draw); else draw();
    restoreScroll();
  }

  document.addEventListener('DOMContentLoaded', () => {
    // якщо сайт підключений до адмінки — спершу дочекатись свіжого вмісту,
    // щоб сторінка малювалась один раз, а не перемальовувалась на очах
    const ready = window.JS_DATA_READY;
    if (ready && ready.then) ready.then(boot, boot);
    else boot();
  });
})();
