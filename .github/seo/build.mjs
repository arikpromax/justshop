/* ============================================================
   SEO: готові сторінки для Google (07.12.2026)

   Сайт малює товари скриптом, тож у файлах сторінок їх немає — Google
   бачить їх пізно й не завжди, а прев'ю в месенджерах — порожні. Тут
   для кожного товару й розділу робимо готову сторінку з назвою, ціною,
   фото й розміткою schema.org уже в самому файлі:
     p/<номер>-<бренд-і-модель>/  — товар (шаблон — tovar.html)
     c/<розділ>/                  — розділ каталогу (шаблон — katalog.html)
     sitemap.xml            — карта сайту: лише те, що є в наявності
     merchant.xml           — каталог для Google Merchant Center (товари з фото й ціною
                              в пошуку, на «Покупках» і під рекламою в YouTube)
   Сторінки — ті самі, що й звичайні: щойно завантажиться скрипт, він
   замінює текстову версію живою (ціни й залишки — свіжі з бази).

   Запуск: node .github/seo/build.mjs  (з кореня сайту). Щодня й після
   змін шаблонів його запускає GitHub (.github/workflows/seo.yml).
   Лише ЧИТАЄ базу — тим самим публічним ключем, що й сайт. Якщо база
   не відповіла чи товарів підозріло мало — нічого не перезаписує.
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SITE = 'https://justshopp.com.ua';
const DB = 'https://ortiatyxntdikaldepbp.supabase.co/rest/v1';
const KEY = 'sb_publishable_UW1Z8ukEU1XWVCdQxIGkDw_firK4hpO';   // той самий публічний ключ, що в platform.js
const SITE_ID = 106;

/* Розділи за призначенням (Біг, Футбол…) і три великі банери — ті самі дані й та
   сама функція поділу, що на сайті: беремо їх просто з data.js, щоб не розійшлись. */
const { GROUPS, SPORTS, sportsOf, groupOf } = new Function(
  fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8') + '\nreturn { GROUPS, SPORTS, sportsOf, groupOf };')();

const get = async q => {
  const r = await fetch(DB + q, { headers: { apikey: KEY } });
  if (!r.ok) throw new Error(q + ' → ' + r.status);
  return r.json();
};
// PostgREST віддає не більше 1000 рядків — беремо сторінками
const all = async q => {
  const out = [];
  for (let off = 0; ; off += 1000) {
    const part = await get(q + '&limit=1000&offset=' + off);
    out.push(...part);
    if (part.length < 1000) return out;
  }
};

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ld = o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';
const num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0;
const money = n => Math.round(n).toLocaleString('uk-UA').replace(/ /g, ' ') + ' грн';
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s);
// розміри по порядку: числа за зростанням, літерні — від XXS до 4XL
const ALPHA = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '4XL'];
const szCmp = (a, b) => {
  const na = Number(String(a).replace(',', '.')), nb = Number(String(b).replace(',', '.'));
  if (!isNaN(na) && !isNaN(nb)) return na - nb;
  const ia = ALPHA.indexOf(String(a).toUpperCase()), ib = ALPHA.indexOf(String(b).toUpperCase());
  if (ia > -1 && ib > -1) return ia - ib;
  return String(a).localeCompare(String(b), 'uk');
};
/* Адреса товару: номер + бренд і модель латиницею (p/1747-nike-dunk-low-gs-white-bordo/).
   ТАК САМО рахують slugOf і tidyBrand в app.js — сайт ставить такі ж посилання; міняти лише разом. */
const BRAND_ALIAS = { 'air jordan': 'Jordan', 'jordan brand': 'Jordan', 'nike sportswear': 'Nike', 'adidas originals': 'adidas', 'new balanse': 'New Balance', 'nb': 'New Balance' };
const tidyBrand = b => { const k = String(b == null ? '' : b).trim(); return BRAND_ALIAS[k.toLowerCase()] || k; };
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
// старі файли й теки генератора, яких більше немає в наборі, — прибираємо
const tidyDir = (dir, keep) => {
  for (const f of fs.readdirSync(dir)) {
    if (keep.has(f)) continue;
    const full = path.join(dir, f);
    if (f.endsWith('.html') || fs.statSync(full).isDirectory()) fs.rmSync(full, { recursive: true, force: true });
  }
};
// службові й тестові позиції Google не показуємо
const isTest = p => /тестов|^test$/i.test(p.label) || /^test$/i.test(p.sku) || p.low < 10;

// Заміна в шаблоні: рівно один збіг, інакше зупинка — щоб зміна шаблону не дала кривих сторінок
const swap = (html, from, to, what) => {
  const n = html.split(from).length - 1;
  if (n !== 1) throw new Error(`шаблон: «${what}» знайдено ${n} разів замість 1`);
  return html.split(from).join(to);
};
// Загальне для обох шаблонів: базова адреса (сторінки лежать у підтеках), заголовок, опис, теги для прев'ю
function head(html, { title, desc, url, image, type, extra }) {
  // свої canonical і теги прев'ю в шаблоні прибираємо — інакше на сторінці їх було б по два
  html = html.replace(/[ \t]*<link rel="canonical"[^>]*>\r?\n?/g, '')
    .replace(/[ \t]*<meta (property="og:[^"]*"|name="twitter:[^"]*")[^>]*>\r?\n?/g, '');
  html = swap(html, '<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="/">', 'charset');
  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`);
  html = html.replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${esc(desc)}">`);
  const tags = [
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:site_name" content="Just shop">`,
    `<meta property="og:locale" content="uk_UA">`,
    image ? `<meta property="og:image" content="${esc(image)}">` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
    extra || ''
  ].filter(Boolean).join('\n');
  return swap(html, '</head>', tags + '\n</head>', '</head>');
}

async function main() {
  const [items, stock] = await Promise.all([
    all(`/items?site_id=eq.${SITE_ID}&select=id,collection,title,text,price,image_url,extra,sort_order&order=collection,sort_order`),
    all(`/stock?site_id=eq.${SITE_ID}&select=item_id,size,qty,reserved,price,old_price`)
  ]);
  const products = items.filter(r => r.collection === 'products');
  const cats = items.filter(r => r.collection === 'cats')
    .map(r => ({ key: (r.extra && r.extra.catkey) || 'c' + r.id, name: r.title }));
  // банери з адмінки — як у platform.js: немає в базі — лишається те, що в data.js
  for (const r of items.filter(x => x.collection === 'groups')) {
    const g = GROUPS.find(x => x.id === (r.extra || {}).key);
    if (g && String(r.title || '').trim()) g.name = r.title.trim();
  }
  const sportRows = items.filter(r => r.collection === 'sports');
  if (sportRows.length) {
    SPORTS.splice(0, SPORTS.length, ...sportRows.map(r => {
      const x = r.extra || {};
      return {
        id: x.key || 's' + r.id, name: r.title, full: String(x.full || '').trim() || r.title,
        rest: x.rest === true || x.rest === 'true',
        words: String(x.words || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean)
      };
    }));
  }
  if (!products.length) throw new Error('база не віддала жодного товару — нічого не змінюю');
  const before = fs.existsSync(path.join(ROOT, 'p')) ? fs.readdirSync(path.join(ROOT, 'p')).filter(f => f.endsWith('.html')).length : 0;
  if (before && products.length < before * 0.5) {
    throw new Error(`товарів ${products.length}, а сторінок було ${before} — підозріло мало, нічого не змінюю`);
  }

  // Залишки й ціни розмірів: у наявності те, чого більше, ніж притримано
  const byItem = new Map();
  for (const s of stock) {
    const list = byItem.get(s.item_id) || [];
    list.push(s);
    byItem.set(s.item_id, list);
  }
  const catName = key => (cats.find(c => c.key === key) || {}).name || 'Каталог';

  const P = products.map(r => {
    const x = r.extra || {};
    const rows = (byItem.get(r.id) || []).filter(s => (Number(s.qty) || 0) - (Number(s.reserved) || 0) > 0);
    const inStock = x.stock !== false && x.stock !== 'false' && rows.length > 0;
    const prices = rows.map(s => num(s.price)).filter(Boolean);
    const base = num(r.price);
    const low = prices.length ? Math.min(...prices) : base;
    // стара (перекреслена) ціна саме того розміру, що дає найнижчу ціну — як «від … » на сайті
    const lowRow = rows.find(s => num(s.price) === low);
    const old = lowRow && num(lowRow.old_price) > low ? num(lowRow.old_price) : 0;
    const high = prices.length ? Math.max(...prices) : base;
    const brand = String(x.brand || '').trim();
    const name = String(r.title || '').trim();
    // бренд на початку, але без повтору, якщо він уже є в назві
    const label = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? brand + ' ' + name : name;
    const photos = (Array.isArray(x.photos) ? x.photos : []).concat(r.image_url ? [r.image_url] : [])
      .filter(u => /^https?:\/\//.test(u));
    const sizes = [...new Set(rows.map(s => String(s.size || '').trim()).filter(Boolean))].sort(szCmp);
    const slug = slugOf(tidyBrand(x.brand), name);
    const dir = r.id + (slug ? '-' + slug : '');
    return {
      id: r.id, dir, label, brand, sku: String(x.sku || '').replace(/__/g, ' + '), cat: x.cat || '', old,
      sports: sportsOf({ cat: x.cat || '', name, kind: String(x.kind || ''), sports: String(x.sports || '').split('\n').map(s => s.trim()).filter(Boolean) }),
      gender: String(x.gender || ''), kids: /дитяч/i.test(name),
      desc: String(r.text || '').trim(), photos, sizes, inStock, low, high,
      url: `${SITE}/p/${dir}/`
    };
  }).filter(p => p.label && p.low > 0 && !isTest(p));

  /* ---------- сторінки товарів ---------- */
  const tovar = fs.readFileSync(path.join(ROOT, 'tovar.html'), 'utf8');
  const outP = path.join(ROOT, 'p');
  fs.mkdirSync(outP, { recursive: true });
  const keepP = new Set();
  for (const p of P) {
    const price = p.low === p.high ? money(p.low) : 'від ' + money(p.low);
    const title = `${p.label} — ціна ${price}, оригінал | Just shop`;
    const desc = clip(`${p.label}. Оригінал з Європи` + (p.inStock && p.sizes.length ? `, розміри в наявності: ${p.sizes.join(', ')}` : p.inStock ? '' : ' — зараз немає в наявності')
      + `. Ціна ${price}. Доставка Новою Поштою по Україні, самовивіз у Києві.`, 300);
    const offer = p.low === p.high
      ? { '@type': 'Offer', price: p.low, priceCurrency: 'UAH' }
      : { '@type': 'AggregateOffer', lowPrice: p.low, highPrice: p.high, priceCurrency: 'UAH', offerCount: p.sizes.length || 1 };
    Object.assign(offer, {
      url: p.url,
      availability: 'https://schema.org/' + (p.inStock ? 'InStock' : 'OutOfStock'),
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: 'Just shop' },
      /* Умови повернення — як у блоці «Обмін і повернення» на сайті: 14 днів,
         поштою, доставку повернення оплачує покупець; шкарпетки й білизна
         обміну не підлягають. Міняються там — міняти й тут. */
      hasMerchantReturnPolicy: p.cat === 'shkarpetky'
        ? { '@type': 'MerchantReturnPolicy', applicableCountry: 'UA', returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted' }
        : {
            '@type': 'MerchantReturnPolicy', applicableCountry: 'UA',
            returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
            merchantReturnDays: 14,
            returnMethod: 'https://schema.org/ReturnByMail',
            returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility'
          }
    });
    const crumbs = [['Головна', SITE + '/'], ['Каталог', SITE + '/katalog']]
      .concat(p.cat ? [[catName(p.cat), `${SITE}/c/${p.cat}/`]] : []).concat([[p.label, p.url]]);
    const extra = [
      `<meta property="product:price:amount" content="${p.low}">`,
      `<meta property="product:price:currency" content="UAH">`,
      `<meta property="product:availability" content="${p.inStock ? 'in stock' : 'out of stock'}">`,
      ld({
        '@context': 'https://schema.org', '@type': 'Product', name: p.label,
        image: p.photos.slice(0, 5), description: p.desc || desc,
        ...(p.sku ? { sku: p.sku } : {}),
        ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand } } : {}),
        offers: offer
      }),
      ld({
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: crumbs.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: u }))
      })
    ].join('\n');
    let html = head(tovar, { title, desc, url: p.url, image: p.photos[0], type: 'product', extra });
    html = swap(html, '<body data-page="tovar">', `<body data-page="tovar" data-id="p${p.id}">`, 'body');
    // текстова версія для пошуковиків; скрипт замінює її живою сторінкою товару
    const text = `
      <nav class="mono"><a href="katalog">Каталог</a>${p.cat ? ` / <a href="c/${esc(p.cat)}/">${esc(catName(p.cat))}</a>` : ''}</nav>
      <h1>${esc(p.label)}</h1>
      ${p.photos[0] ? `<img src="${esc(p.photos[0])}" alt="${esc(p.label)}" width="600" height="600">` : ''}
      <p>${p.inStock ? 'Ціна' : 'Була ціна'}: ${esc(price)}${p.inStock ? '' : ' — зараз немає в наявності'}</p>
      ${p.inStock && p.sizes.length ? `<p>Розміри в наявності: ${esc(p.sizes.join(', '))}</p>` : ''}
      ${p.sku ? `<p>Артикул: ${esc(p.sku)}</p>` : ''}
      ${p.desc ? `<p>${esc(p.desc)}</p>` : ''}
    `;
    html = swap(html, '<div class="pdp" id="pdp"></div>', `<div class="pdp" id="pdp">${text}</div>`, '#pdp');
    keepP.add(p.dir);
    fs.mkdirSync(path.join(outP, p.dir), { recursive: true });
    fs.writeFileSync(path.join(outP, p.dir, 'index.html'), html);
  }
  // товари, яких більше немає в базі, і старі адреси (p/977.html, стара назва) — прибираємо;
  // посилання на них ловить 404.html і веде на звичайну сторінку товару
  tidyDir(outP, keepP);

  /* ---------- сторінки розділів ---------- */
  const katalog = fs.readFileSync(path.join(ROOT, 'katalog.html'), 'utf8');
  const outC = path.join(ROOT, 'c');
  fs.mkdirSync(outC, { recursive: true });
  const keepC = new Set();
  const live = P.filter(p => p.inStock);
  const usedCats = [];
  // attr — яким фільтром відкривається сторінка: розділ каталогу, призначення чи великий банер
  const sections = cats.map(c => ({ ...c, attr: 'cat', has: p => p.cat === c.key }))
    .concat(SPORTS.map(s => ({ key: s.id, name: s.full, attr: 'sport', has: p => p.sports.includes(s.id) })))
    .concat(GROUPS.map(g => ({ key: g.id, name: g.name, attr: 'grp', has: p => groupOf(p.cat) === g.id })));
  for (const c of sections) {
    if (keepC.has(c.key) || !/^[A-Za-z0-9_-]+$/.test(c.key)) continue;   // «Взуття» й «Аксесуари» вже є як розділи
    const list = live.filter(c.has);
    if (!list.length) continue;
    usedCats.push(c);
    const brands = [...new Set(list.map(p => tidyBrand(p.brand)).filter(Boolean))].slice(0, 5);
    const from = Math.min(...list.map(p => p.low));
    const url = `${SITE}/c/${c.key}/`;
    const title = `${c.name} — оригінал з Європи${brands.length ? ': ' + brands.slice(0, 3).join(', ') : ''} | Just shop`;
    const desc = clip(`${c.name} в наявності: ${list.length} ${list.length === 1 ? 'позиція' : 'позицій'}`
      + (brands.length ? `, ${brands.join(', ')}` : '') + `, від ${money(from)}. Оригінал з Європи. Доставка Новою Поштою по Україні, самовивіз у Києві.`, 300);
    const extra = [
      ld({
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: [['Головна', SITE + '/'], ['Каталог', SITE + '/katalog'], [c.name, url]]
          .map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: u }))
      }),
      ld({
        '@context': 'https://schema.org', '@type': 'ItemList', name: c.name,
        itemListElement: list.slice(0, 100).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: p.url, name: p.label }))
      })
    ].join('\n');
    let html = head(katalog, { title, desc, url, image: list[0].photos[0], type: 'website', extra });
    html = swap(html, '<body data-page="katalog">', `<body data-page="katalog" data-${c.attr}="${esc(c.key)}">`, 'body');
    html = swap(html, '<h1 class="dsp h-lg">Каталог</h1>', `<h1 class="dsp h-lg">${esc(c.name)}</h1>`, 'h1');
    const links = `<ul>${list.map(p => `<li><a href="p/${p.dir}/">${esc(p.label)}</a> — ${esc(p.low === p.high ? money(p.low) : 'від ' + money(p.low))}</li>`).join('')}</ul>`;
    html = swap(html, '<div id="shop"></div>', `<div id="shop">${links}</div>`, '#shop');
    keepC.add(c.key);
    fs.mkdirSync(path.join(outC, c.key), { recursive: true });
    fs.writeFileSync(path.join(outC, c.key, 'index.html'), html);
  }
  tidyDir(outC, keepC);

  /* ---------- карта сайту ---------- */
  const urls = [
    [SITE + '/', '1.0'], [SITE + '/katalog', '0.9'], [SITE + '/dostavka', '0.5'], [SITE + '/kontakty', '0.5']
  ].concat(usedCats.map(c => [`${SITE}/c/${c.key}/`, '0.8']))
    .concat(live.map(p => [p.url, '0.7']));
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + urls.map(([u, pr]) => `  <url><loc>${u}</loc><priority>${pr}</priority></url>`).join('\n')
    + '\n</urlset>\n';
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), xml);

  /* ---------- каталог для Google Merchant Center ----------
     Лише те, що є в наявності й має фото. Ціна — найнижча з розмірів у наявності
     (як «від …» на сторінці товару); є перекреслена — йде як стара ціна, а нова — sale_price.
     Доставку й повернення Google бере з налаштувань самого Merchant Center. */
  const GCAT = { vzuttia: '187', shkarpetky: '209', aksesuary: '166' };   // решта — одяг (1604)
  const GENDER = { m: 'male', w: 'female' };
  const feed = live.filter(p => p.photos.length && p.brand);
  const tag = (k, v) => (v === '' || v == null ? '' : `      <g:${k}>${esc(v)}</g:${k}>\n`);
  const itemsXml = feed.map(p => {
    const desc = clip(p.desc || `${p.label}. Оригінал з Європи` + (p.sizes.length ? `, розміри в наявності: ${p.sizes.join(', ')}` : '')
      + '. Доставка Новою Поштою по Україні, самовивіз у Києві.', 4900);
    return '    <item>\n'
      + tag('id', p.id)
      + tag('title', clip(p.label, 150))
      + tag('description', desc)
      + tag('link', p.url)
      + tag('image_link', p.photos[0])
      + p.photos.slice(1, 10).map(u => tag('additional_image_link', u)).join('')
      + tag('availability', 'in_stock')
      + tag('condition', 'new')
      + tag('price', (p.old || p.low).toFixed(2) + ' UAH')
      + (p.old ? tag('sale_price', p.low.toFixed(2) + ' UAH') : '')
      + tag('brand', tidyBrand(p.brand))
      + (p.sku ? tag('mpn', p.sku) : tag('identifier_exists', 'no'))
      + tag('google_product_category', GCAT[p.cat] || '1604')
      + tag('product_type', catName(p.cat))
      + tag('gender', GENDER[p.gender] || 'unisex')
      + tag('age_group', p.kids ? 'kids' : 'adult')
      + '    </item>';
  }).join('\n');
  const rss = '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n  <channel>\n'
    + '    <title>Just shop — оригінальні речі з Європи</title>\n    <link>' + SITE + '/</link>\n'
    + '    <description>Каталог товарів у наявності</description>\n'
    + itemsXml + '\n  </channel>\n</rss>\n';
  fs.writeFileSync(path.join(ROOT, 'merchant.xml'), rss);

  console.log(`товарів: ${P.length} (у наявності ${live.length}), розділів: ${usedCats.length}, у карті сайту: ${urls.length}, у каталозі Merchant: ${feed.length}`);
}

main().catch(e => { console.error('SEO: ' + e.message); process.exit(1); });
