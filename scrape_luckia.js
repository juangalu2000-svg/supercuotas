// DIAGNOSTICO: abre la pagina de Supercuotas de Luckia y guarda texto, HTML, captura
// y las respuestas JSON de red (para ver si hay una API facil de leer).
const { chromium } = require('playwright');
const fs = require('fs');

const URLS = [
  'https://apuestas.luckia.es/apuestas/supercuotas/50/?date=sve',
  'https://www.luckia.es/apuestas/'
];

async function probar(browser, url, n) {
  const ctx = await browser.newContext({
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    viewport: { width: 1280, height: 1000 },
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
  });
  const page = await ctx.newPage();
  const red = [];
  page.on('response', async r => {
    try {
      if (!/json/i.test(r.headers()['content-type'] || '')) return;
      const body = await r.text();
      red.push({ url: r.url(), status: r.status(), bytes: body.length, cuerpo: body.slice(0, 300000) });
    } catch (e) {}
  });
  console.log('=== ' + url);
  let status = null;
  try {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    status = resp && resp.status();
  } catch (e) { console.log('Error al abrir: ' + e.message.split('\n')[0]); }
  console.log('HTTP ' + status);
  await page.waitForTimeout(10000);

  const texto = await page.evaluate(() => document.body ? document.body.innerText : '');
  fs.writeFileSync('salida_luckia_' + n + '.txt', texto);
  fs.writeFileSync('salida_luckia_' + n + '.html', await page.content());
  await page.screenshot({ path: 'captura_luckia_' + n + '.png', fullPage: true });
  fs.writeFileSync('red_luckia_' + n + '.json', JSON.stringify(red, null, 1));

  console.log('Caracteres de texto: ' + texto.length);
  console.log('Contiene "Supercuotas": ' + /supercuotas/i.test(texto) + ' | contiene "→": ' + texto.includes('→'));
  console.log('Frames: ' + page.frames().map(f => f.url()).join(' | '));
  console.log('Respuestas JSON: ' + red.length);
  red.slice(0, 40).forEach(r => console.log('  ' + r.status + ' ' + r.bytes + ' ' + r.url.slice(0, 140)));
  console.log(texto.slice(0, 1200));
  await ctx.close();
  return { status, largo: texto.length };
}

(async () => {
  const browser = await chromium.launch();
  for (let i = 0; i < URLS.length; i++) await probar(browser, URLS[i], i + 1);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
