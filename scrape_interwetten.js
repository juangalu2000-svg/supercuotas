// Lee las Odds Boost de Interwetten (DOM por data-testid) y envia JSON a tu GAS.
// OJO: Interwetten bloquea IPs fuera de Espana. Ejecutar desde IP espanola.
const { chromium } = require('playwright');
const fs = require('fs');

const URL = 'https://www.interwetten.es/es/apuestas-deportivas';

function extraerEnPagina() {
  const txt = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const num = s => { const x = parseFloat(String(s).replace(',', '.')); return isNaN(x) ? null : x; };
  const q = (el, id) => el.querySelector('[data-testid="' + id + '"]');
  const items = [];
  document.querySelectorAll('[data-testid="oddsBoostCardContainer"]').forEach(el => {
    const icon = q(el, 'oddsBoostCardHeaderIcon');
    const deporte = icon ? ((icon.className.match(/sports-kos-(\d+)/) || [])[1] || '') : '';
    const mejorada = num(txt(q(el, 'oddsBoostCardFooterOddBoost')));
    const anterior = num(txt(q(el, 'oddsBoostCardFooterOddOld')));
    if (mejorada === null) return;
    items.push({
      id: (el.id || '').replace('oddsboostCard-', ''),
      partido: txt(q(el, 'oddsBoostCardHeaderName')),
      mercado: txt(q(el, 'oddsBoostCardBodyContentMarket')),
      seleccion: txt(q(el, 'oddsBoostCardBodyContentTip')),
      deporte: deporte, anterior: anterior, mejorada: mejorada
    });
  });
  return items;
}

async function main() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    viewport: { width: 420, height: 900 },
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36'
  });
  const page = await ctx.newPage();
  const resp = await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  console.log('HTTP ' + (resp && resp.status()));
  await page.waitForTimeout(5000);

  // abrir la pestana Odds Boost
  try { await page.getByText('Odds Boost', { exact: true }).first().click({ timeout: 10000 }); }
  catch (e) { console.log('No pude pulsar la pestana Odds Boost: ' + e.message.split('\n')[0]); }
  try { await page.waitForSelector('[data-testid="oddsBoostCardContainer"]', { timeout: 30000 }); }
  catch (e) { console.log('No aparecieron tarjetas en 30 s'); }

  // por si el carrusel carga al desplazar: recorre y acumula por id
  const todas = new Map();
  for (let i = 0; i < 12; i++) {
    (await page.evaluate(extraerEnPagina)).forEach(it => todas.set(it.id, it));
    const moved = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="oddsBoostCardContainer"]');
      let p = c && c.parentElement;
      while (p && p.scrollWidth <= p.clientWidth + 5) p = p.parentElement;
      if (!p) return false;
      const antes = p.scrollLeft;
      p.scrollLeft += p.clientWidth * 0.8;
      return p.scrollLeft !== antes;
    });
    await page.waitForTimeout(600);
    if (!moved) break;
  }
  const items = [...todas.values()];
  fs.writeFileSync('salida_interwetten.json', JSON.stringify(items, null, 1));
  console.log('Tarjetas: ' + items.length);
  items.forEach(i => console.log(i.deporte + ' | ' + i.partido + ' | ' + i.mercado + ' | ' + i.seleccion + ' | ' + i.anterior + ' -> ' + i.mejorada));

  if (!items.length) {
    fs.writeFileSync('salida_interwetten.html', await page.content());
    await page.screenshot({ path: 'captura_interwetten.png', fullPage: true });
    console.error('Sin tarjetas: bloqueo geografico o cambio de pagina.');
    await browser.close();
    process.exit(1);
  }

  const { GAS_URL, GAS_KEY } = process.env;
  if (GAS_URL && GAS_KEY) {
    const r = await fetch(GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ key: GAS_KEY, fuente: 'interwetten', items: items }),
      redirect: 'follow'
    });
    console.log('GAS ' + r.status + ': ' + (await r.text()).slice(0, 300));
  } else {
    console.log('Sin GAS_URL/GAS_KEY: no se envia nada');
  }
  await browser.close();
}
main().catch(e => { console.error(e); process.exit(1); });
