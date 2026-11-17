// Lee las Supercuotas de Winamax y envia el bloque de texto a tu GAS.
const { chromium } = require('playwright');
const fs = require('fs');

const URL = 'https://www.winamax.es/apuestas-deportivas/sports/100000';

(async () => {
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
  await page.waitForTimeout(8000);

  const texto = await page.evaluate(() => document.body.innerText);
  fs.writeFileSync('salida.txt', texto);

  // bloque de tarjetas: desde el ultimo "Supercuotas" hasta la cesta; si la pagina trae
  // otro orden, se envia todo el texto y el parser de GAS localiza las tarjetas
  if (texto.length < 500) {
    console.error('Texto casi vacio (posible bloqueo o pagina no cargada)');
    process.exit(1);
  }
  const ini = texto.lastIndexOf('\nSupercuotas\n');
  let fin = texto.indexOf('\n0\nselecciones', ini);
  if (fin < 0) fin = texto.indexOf('¡Tu cesta', ini);
  let bloque;
  if (ini >= 0 && fin > ini) bloque = texto.slice(ini + 1, fin);
  else { console.log('Sin bloque delimitado: se envia todo el texto'); bloque = texto; }
  console.log('Bloque (' + bloque.length + ' car.):\n' + bloque);

  const { GAS_URL, GAS_KEY } = process.env;
  if (GAS_URL && GAS_KEY) {
    const r = await fetch(GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ key: GAS_KEY, texto: bloque }),
      redirect: 'follow'
    });
    console.log('GAS ' + r.status + ': ' + (await r.text()).slice(0, 300));
  } else {
    console.log('Sin GAS_URL/GAS_KEY: no se envia nada');
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
