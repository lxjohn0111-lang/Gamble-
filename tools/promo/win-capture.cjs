// Deterministic win-celebration screenshots (virtual clock): node tools/promo/win-capture.cjs <W> <H> <touch 0|1> <outPrefix> [station]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [W, H, touch, out, type] = [+process.argv[2], +process.argv[3], process.argv[4] === '1', process.argv[5], process.argv[6] || 'slots'];
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, 'vclock.js') });
  await page.goto('http://localhost:5173/?day=3', { waitUntil: 'load' });
  const adv = (n = 1) => page.evaluate((n) => { for (let i = 0; i < n; i++) window.__vclock.advance(1000 / 30); }, n);
  for (let i = 0; i < 4000; i++) {
    try { if (await page.evaluate(() => !!(window.__gamble && window.__gamble.director && window.__gamble.director.phase === 'play'))) break; await adv(); }
    catch (e) { await new Promise((r) => setTimeout(r, 500)); } // dev-server reload during boot
  }
  await page.evaluate((type) => {
    const G = window.__gamble, D = G.director; G.renderer.autoQuality = false; G.renderer.setQuality('low');
    G.ui.hint = () => {}; G.ui.hideHint();
    document.querySelectorAll('.intro,.toast').forEach((e) => e.remove());
    const st = D.stations.find((s) => s.type === type && !s.video && !(s.def && s.def.high));
    const seat = st.npcSeats && st.npcSeats.find((x) => x.kind !== 'table'); if (seat && seat.taken && seat.taken.leaveSeat) seat.taken.leaveSeat();
    const p = st.interactWorld(); D.player.spawn(p.x, p.z, Math.atan2(-(st.worldPos().x - p.x), -(st.worldPos().z - p.z)));
    D.enterStation(st); window.__st = st;
  }, type);
  for (let i = 0; i < 60; i++) await adv();
  const shot = (n) => page.screenshot({ path: `${out}-${n}.jpg`, type: 'jpeg', quality: 82, timeout: 180000 });
  await page.evaluate(() => { document.querySelectorAll('.toast').forEach((e) => e.remove()); window.__st.celebrate(30, 10); });
  await adv(8); await shot('small'); // 0.27 s
  await adv(40);
  await page.evaluate(() => window.__st.celebrate(27800, 200));
  for (const [f, n] of [[12, 'jp-big'], [38, 'jp-mega'], [40, 'jp-jackpot'], [40, 'jp-end']]) { await adv(f); await shot(n); }
  console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no page errors');
  await browser.close();
})();
