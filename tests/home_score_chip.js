// 홈 첫 화면 '점수 변동' 칩(2026-12-15): 최근 7일 안에 라인 점수가 바뀌면 머리 줄에 칩, 8일 지난 변경은 안 보임,
// 점수 변동 화면을 안 봤으면 NEW 점 → 누르면 #/scores, 다녀오면 NEW 점이 꺼짐. 휴대폰에서도 스크롤 없이 화면 안에 보임
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b); const now = Date.now(), p = seed.players;
  seed.meta.find((m) => m.id === 'scorelog').items = [{ at: now - 8 * 864e5, pid: p[0].id, name: p[0].name, lane: 'top', from: 10, to: 12 }];
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); await A.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'home', 1500);
  ok(!(await A.$('.hm-sc')), '8일 지난 변경만 있으면 칩 없음');
  await A.evaluate(async (ps) => { const { S } = await import('/js/core.js'); await S.store.tx('meta', 'scorelog', (x) => ({ items: [...(x?.items || []), { at: Date.now() - 3600e3, pid: ps[0], name: 'x', lane: 'mid', from: 15, to: 18 }, { at: Date.now() - 1800e3, pid: ps[1], name: 'y', lane: 'sup', from: 15, to: 13 }] })); }, [p[1].id, p[2].id]);
  await A.waitForTimeout(1200);
  const t = await A.evaluate(() => { const c = document.querySelector('.hm-top .hm-sc'); return c && { txt: c.textContent, nw: c.classList.contains('new'), dot: !!c.querySelector('.hm-scd') }; });
  ok(t && /점수 변동/.test(t.txt) && /▲1/.test(t.txt) && /▼1/.test(t.txt), '새 변경이 생기면 실시간으로 칩 ▲1 ▼1: ' + t?.txt);
  ok(t?.nw && t?.dot, '안 본 변경은 NEW 점');
  await A.click('.hm-sc'); await A.waitForTimeout(800);
  ok(await A.evaluate(() => location.hash === '#/scores'), '누르면 점수 변동 화면');
  await open(A, 'home', 1200);
  ok(await A.evaluate(() => { const c = document.querySelector('.hm-sc'); return c && !c.classList.contains('new') && !c.querySelector('.hm-scd'); }), '다녀오면 NEW 점 꺼지고 칩은 남음');
  for (const w of [360, 390]) {
    const M = await client(b, be, 'WORK', 'M' + w, { ctx: await device(b, be, 'WORK', 'M' + w, { viewport: { width: w, height: 740 }, isMobile: true, hasTouch: true }) });
    await open(M, 'home', 1500);
    const r = await M.evaluate(() => { const c = document.querySelector('.hm-sc'), b = c?.getBoundingClientRect(), s = document.querySelector('.hm-top .hm-sz.sz-home')?.getBoundingClientRect(); return b && { top: b.top, bot: b.bottom, l: b.left, r: b.right, sr: s?.right, vis: getComputedStyle(c.querySelector('b')).display !== 'none', sw: document.documentElement.scrollWidth }; });
    ok(r && r.top >= 0 && r.bot < 300 && r.l >= 0 && r.r <= w && (r.sr || 0) <= w && r.vis && r.sw <= w, `휴대폰 ${w}px: 스크롤 없이 위쪽에 '점수 변동' 글자까지 보이고 넘치지 않음 ${JSON.stringify(r)}`);
  }
  await b.close();
})();
