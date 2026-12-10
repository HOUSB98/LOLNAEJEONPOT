// 문파 상점·금고 없앰(2026-12-10): 옛 주소 #/gshop은 천하정세로, 메뉴·위쪽 탭에 상점 없음, 천하정세에 금고·보유 아이템 없음,
// DB에 남은 상점 효과(포고문·칭호·현상금·연회·수련장·영약·도전장)는 어느 화면에도 안 보임(DB 기록은 지우지 않음), 휴대폰 가로 넘침 없음
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); A.on('dialog', (d) => d.accept());
  await open(A, 'rank', 900);
  const G = await A.evaluate(async () => {
    const { S } = await import('/js/core.js'); const g = await import('/js/guild.js');
    await g.createGuilds(g.balance(Object.keys(S.store.data.players)));
    const P = Object.values(S.store.data.players), j = P.filter((p) => p.guild === 'j').map((p) => p.id), m = P.filter((p) => p.guild === 'm').map((p) => p.id), far = Date.now() + 864e5;
    await S.store.patch('meta', 'guild', { fx: { j: { feast: { exp: far }, dojo: 3, pill: 2, chal: { exp: far }, favor: { id: j[0], exp: far }, title: { t: '천하제일', exp: far }, banner: { t: '포고문 시험', exp: far }, spy: { exp: far } }, m: { bounty: { id: j[1], exp: far } } } });
    return { j, m };
  });
  await A.waitForTimeout(600);
  await open(A, 'gshop', 1500);
  ok(await A.evaluate(() => location.hash === '#/guilds'), '옛 주소 #/gshop → 천하정세');
  const gx = await A.evaluate(() => ({ nav: [...document.querySelectorAll('.subnav a')].map((a) => a.getAttribute('href')).join(), side: !!document.querySelector('#nav a[href="#/gshop"]'), gold: !!document.querySelector('[data-k=gold], [data-k=it], .wl-chal'), txt: document.body.innerText }));
  ok(!/gshop/.test(gx.nav) && !gx.side, `메뉴·위쪽 탭에 문파 상점 없음 → ${gx.nav}`);
  ok(!gx.gold && !/문파 금고|보유 아이템|도전장/.test(gx.txt), '천하정세: 금고·보유 아이템·도전장 없음');
  await open(A, 'jeongpa', 1300);
  ok(await A.evaluate(() => !document.querySelector('.gd-hero.feast, .gd-hero[class*=dojo], .gd-lant, .gd-gold, .gttl, .gd-tt.fav, .gw-chal') && !/금고|첩보/.test(document.querySelector('main, #app, body').innerText)), '정파 화면: 연회·수련장·금고·문파 칭호·총애·도전장·첩보 없음');
  await open(A, 'magyo', 1300);
  ok(!(await A.$('.gbty')), '현상금 💰 표시 없음');
  await open(A, `players/${G.j[0]}`, 1300);
  ok(!(await A.$('.pd-gttl')), '선수 화면에 문파 칭호 없음');
  await open(A, 'home', 1000);
  ok(!(await A.$('.gd-ban')), '홈에 포고문 없음');
  ok(await A.evaluate(async () => { const g = await import('/js/guild.js'); return g.pill('j') === 0 && !g.fxOn('j', 'feast'); }), '영약·연회 효과 꺼짐(계산에서도)');
  ok(!!be.db.meta.guild.fx?.j?.feast, 'DB의 옛 효과 기록은 그대로(지우지 않음)');
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) });
  for (const h of ['guilds', 'jeongpa']) { await open(M, h, 1300); const w = await M.evaluate(() => document.documentElement.scrollWidth); ok(w <= 361, `휴대폰 ${h} 가로 넘침 없음(${w})`); }
  const errs = [...A.errs, ...M.errs]; console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
