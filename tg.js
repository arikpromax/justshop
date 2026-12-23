/* ============================================================
   МАГАЗИН УСЕРЕДИНІ TELEGRAM
   Цей файл app.js вантажить лише тоді, коли сайт відкрито в Telegram
   (вхід — tg.html). У звичайному браузері його немає зовсім.
   Замовлення йде тим самим шляхом, що й із сайту; тут лише те, чого
   в браузері не буває: хто покупець (щоб надіслати йому ТТН), дозвіл
   писати, кнопка «Назад» Telegram і посилання назовні.
   ============================================================ */
(() => {
  const FN = window.JS_FN ? JS_FN.replace('tg-bot', 'tg-shop') : '';
  const SITE = window.JS_DB ? JS_DB.id : 0;
  const read = (box, k) => { try { return JSON.parse(box.getItem(k) || 'null'); } catch (e) { return null; } };
  const save = (box, k, v) => { try { v == null ? box.removeItem(k) : box.setItem(k, JSON.stringify(v)); } catch (e) {} };

  const params = read(sessionStorage, '__telegram__initParams') || Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  const init = params.tgWebAppData || '';
  let user = {};
  try { user = JSON.parse(new URLSearchParams(init).get('user') || '{}'); } catch (e) {}

  const api = (name, body) => fetch(FN + '?app=' + name + '&site=' + SITE, {
    method: 'POST', body: JSON.stringify(Object.assign({ init: init }, body)), keepalive: true
  }).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });

  // Бібліотека Telegram: без неї магазин однаково працює, лише без його кнопок
  const sdk = new Promise(ok => {
    const s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-web-app.js';
    s.onload = () => ok(window.Telegram && Telegram.WebApp || null);
    s.onerror = () => ok(null);
    document.head.appendChild(s);
  });
  const from = (w, v) => !!w && w.isVersionAtLeast(v);

  /* Адреса бота потрібна, щоб банк повернув покупця сюди, в Telegram */
  const hello = () => {
    const was = read(sessionStorage, 'js_tg_hello');
    if (was) return Promise.resolve(was);
    return api('hello').then(r => { if (r && r.ok) save(sessionStorage, 'js_tg_hello', r); return r; });
  };
  const payBack = (id, ref) => hello().then(r => (r && r.bot ? 'https://t.me/' + r.bot + '?startapp=paid-' + id + '-' + ref : '')).catch(() => '');

  /* Чиє замовлення — щоб бот знав, кому слати ТТН. Немає звʼязку — памʼятаємо
     й пробуємо на наступній сторінці, поки замовлення свіже. */
  const LINK = 'js_tg_link';
  const sendLink = p => api('link', { id: p.id, ref: p.ref }).then(r => { save(localStorage, LINK, null); return r; });
  const link = (id, ref) => {
    const p = { id: id, ref: ref, at: Date.now() };
    save(localStorage, LINK, p);
    return sendLink(p).catch(() => new Promise(r => setTimeout(r, 2000)).then(() => sendLink(p))).catch(() => null);
  };
  const left = read(localStorage, LINK);
  if (left) { if (Date.now() - left.at < 3000e3) sendLink(left).catch(() => {}); else save(localStorage, LINK, null); }

  /* Дозвіл писати покупцеві. Уже є — не питаємо; Telegram показує власне віконце. */
  const WRITE = 'js_tg_write';
  const canWrite = () => user.allows_write_to_pm === true || !!read(localStorage, WRITE);
  const askWrite = () => (canWrite() ? Promise.resolve(true) : sdk.then(w => new Promise(ok => {
    if (!from(w, '6.9')) return ok(false);
    try {
      w.requestWriteAccess(yes => {
        if (yes) { save(localStorage, WRITE, 1); api('write').catch(() => {}); }
        ok(!!yes);
      });
    } catch (e) { ok(false); }
  })));

  // «Повідомити, коли зʼявиться розмір»: ok, deny — не дозволив писати, fail — немає звʼязку
  const wait = (item, size) => askWrite().then(yes => (!yes ? 'deny'
    : api('wait', { item: item, size: size }).then(r => (r && r.ok ? 'ok' : 'fail')).catch(() => 'fail')));

  const open = url => sdk.then(w => { if (w) w.openLink(url); else location.href = url; });

  window.JS_TG = { link: link, askWrite: askWrite, canWrite: canWrite, wait: wait, payBack: payBack, open: open };

  /* Вікно Telegram: на весь екран, гортання вниз не закриває магазин, зверху
     працює «Назад». На першій сторінці замість нього — хрестик Telegram. */
  const here = location.pathname + location.search;
  let first = read(sessionStorage, 'js_tg_first');
  if (!first) { first = here; save(sessionStorage, 'js_tg_first', first); }
  sdk.then(w => {
    if (!w) return;
    w.ready(); w.expand();
    if (from(w, '7.7')) w.disableVerticalSwipes();
    if (from(w, '6.9')) w.setHeaderColor('#ffffff');
    if (!from(w, '6.1')) return;
    w.BackButton.onClick(() => history.back());
    const paint = () => (here === first ? w.BackButton.hide() : w.BackButton.show());
    paint();
    // сторінку дістали з памʼяті браузера: Telegram памʼятає кнопку від попередньої
    addEventListener('pageshow', e => { if (e.persisted) { here === first ? w.BackButton.show() : w.BackButton.hide(); paint(); } });
  });

  /* Посилання назовні: на Telegram — у самому Telegram, решта й оферта — у браузері,
     щоб магазин із заповненим кошиком лишився відкритим. */
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || !/^https?:$/.test(a.protocol)) return;
    if (a.origin === location.origin && a.target !== '_blank') return;
    const w = window.Telegram && Telegram.WebApp;
    if (!w) return;
    e.preventDefault();
    if (a.hostname === 't.me') w.openTelegramLink(a.href); else w.openLink(a.href);
  });
})();
