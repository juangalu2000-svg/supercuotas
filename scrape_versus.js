// Lee las Cuotas Mejoradas de Versus (DOM, no texto) y envia JSON a tu GAS.
const { chromium } = require('playwright');
const fs = require('fs');

const URL = 'https://www.versus.es/apuestas/price-boost';

// Se ejecuta dentro de la pagina (o sobre un document de prueba)
function extraerEnPagina() {
  const txt = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const num = s => { const x = parseFloat(String(s).replace(',', '.')); return isNaN(x) ? null : x; };
  const eventoDe = el => {
    let p = el.parentElement;
    while (p && !p.querySelector('.ta-EventHeaderButton')) p = p.parentElement;
    return p;
  };
  const items = [];
  let combos = 0;
  document.querySelectorAll('.ta-PriceBoostItem, .ta-PrebuiltBet').forEach(el => {
    const ev = eventoDe(el);
    if (!ev) return;
    const h = ev.querySelector('.ta-EventHeaderButton');
    const local = txt(h.querySelector('.ta-firstParticipantName'));
    const visit = txt(h.querySelector('.ta-secondParticipantName'));
    const m = txt(h).match(/(Hoy|Mañana|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{1,2}\s+[a-zç]{3,4}\.?),?\s*(\d{1,2}:\d{2})/);
    const hora = m ? m[1] + ' ' + m[2] : '';
    if (el.classList.contains('ta-PrebuiltBet')) { combos++; return; }  // combinadas de un partido: manual
    const lab = el.querySelectorAll('.ta-labelContainer > div');
    const info = el.querySelector('.ta-priceInformationContainer');
    const antes = info ? info.querySelector('.ta-FlexPane > div:nth-child(2)') : null;
    const mejorada = num(txt(el.querySelector('.ta-price_text')));
    if (lab.length < 2 || mejorada === null) return;
    items.push({
      partido: local + ' vs ' + visit, hora: hora,
      seleccion: txt(lab[0]), mercado: txt(lab[1]),
      anterior: antes ? num(txt(antes)) : null, mejorada: mejorada,
      evento: (h.getAttribute('href') || '').split('/').pop()
    });
  });
  return { items: items, combos: combos };
}
module.exports = { extraerEnPagina };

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
  try { await page.getByText('RECHAZAR TODO', { exact: false }).first().click({ timeout: 4000 }); } catch (e) {}
  try { await page.waitForSelector('.ta-PriceBoostItem, .ta-PrebuiltBet', { timeout: 30000 }); }
  catch (e) { console.log('No aparecieron tarjetas en 30 s'); }
  await page.waitForTimeout(2000);

  const datos = await page.evaluate(extraerEnPagina);
  fs.writeFileSync('salida_versus.json', JSON.stringify(datos, null, 1));
  console.log('Items de una pata: ' + datos.items.length + ' | combinadas (se ignoran): ' + datos.combos);
  datos.items.forEach(i => console.log(i.partido + ' | ' + i.seleccion + ' | ' + i.mercado + ' | ' + i.anterior + ' -> ' + i.mejorada));

  if (!datos.items.length && !datos.combos) {
    fs.writeFileSync('salida_versus.html', await page.content());
    await page.screenshot({ path: 'captura_versus.png', fullPage: true });
    console.error('Sin tarjetas: posible bloqueo o cambio de pagina. Revisa el artefacto.');
    await browser.close();
    process.exit(1);
  }

  const { GAS_URL, GAS_KEY } = process.env;
  if (GAS_URL && GAS_KEY) {
    const r = await fetch(GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ key: GAS_KEY, fuente: 'versus', items: datos.items }),
      redirect: 'follow'
    });
    console.log('GAS ' + r.status + ': ' + (await r.text()).slice(0, 300));
  } else {
    console.log('Sin GAS_URL/GAS_KEY: no se envia nada');
  }
  await browser.close();
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
