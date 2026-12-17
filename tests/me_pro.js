// 2026-12-16 전문 분석 보강: 내 페이지(기간 '최근 20판' · 승률 오차 범위 · 빠른 비교 · op.gg식 전적 거르기/더 보기 · 플레이스타일 · 분포·기복 · 빌드 분석),
// 경기 상세 '경기 분석', 챔피언 화면 '리그 메타' 탭, 두 선수 비교(레이더·리플레이 지표·같은 챔피언·맞라인 라인전)
const { chromium } = require('playwright'); const H = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await H.makeSeed(b);
  let r = 7; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const IT = [3031, 6672, 3006, 3094, 3036, 3072, 3157, 3089, 3020, 3071];
  for (const m of seed.matches) { m.dur = (22 + rnd() * 18) * 60000; m.stats = {}; for (const id of [...m.blue, ...m.red]) m.stats[id] = { v: 2, cs: Math.round(120 + rnd() * 180), gold: Math.round(8000 + rnd() * 8000), dmg: Math.round(8000 + rnd() * 30000), taken: Math.round(10000 + rnd() * 25000), vis: Math.round(10 + rnd() * 50), wards: 8, lvl: 14, items: [0, 1, 2, 3, 4, 5].map(() => IT[Math.floor(rnd() * IT.length)]).concat([3363]), ru: [8005, 9111, 9104, 8014, 8139, 8135, 8000, 8100], pd: Math.round(rnd() * 20000), md: Math.round(rnd() * 15000), td: 500, cc: 10, obj: 2000, mit: 5000, healT: 0, shT: 0, jk: 0, wk: 3, cw: 2, tur: 1000, dead: 100, tw: 1 }; }
  const be = new H.Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const pid = seed.players[0].id, pid2 = seed.players[1].id, mid = seed.matches[seed.matches.length - 1].id;
  const P = await H.client(b, be, 'WORK', 'A');
  await P.addInitScript(() => { if (location.origin === 'https://site.test') sessionStorage.setItem('naejeon:pop:me-1216', '1'); });
  await H.open(P, 'me/' + pid, 1500);
  ok(/±\d+/.test(await P.$eval('.rp-stats', (e) => e.innerText)), '표지 승률에 90% 오차 범위(±%p)');
  ok((await P.$$('.rp-cmpq button')).length === 3, '빠른 비교 3개(라인 1위·랭킹 1위·비슷한 OVR)');
  await P.click('.rp-cmpq button'); await P.waitForTimeout(600);
  ok(!!(await P.$('.rp-cmpbar.on')), '빠른 비교 누르면 비교 켜짐');
  await P.click('[data-a=meMode][data-m=r20]'); await P.waitForTimeout(1200);
  ok(/최근 20판 · 20판/.test(await P.$eval('.rp-meta', (e) => e.textContent)), "기간 '최근 20판': 내 경기 20판으로 다시 계산");
  await P.click('[data-a=meMode][data-m=""]'); await P.waitForTimeout(800);
  await P.click('[data-a=meTab][data-t=log]'); await P.waitForTimeout(800);
  const n0 = (await P.$$('.rp-card.recent .rp-m')).length;
  ok(n0 === 10 && !!(await P.$('.rp-lgs')) && (await P.$$('.rp-card.recent .rp-its')).length === 10, `전적: 요약 + 10줄 + 줄마다 아이템 (${n0})`);
  await P.click('[data-a=meLogMore]'); await P.waitForTimeout(600);
  ok((await P.$$('.rp-card.recent .rp-m')).length === 20, '10판 더 보기 → 20줄');
  await P.click('[data-a=meLogF][data-f=w]'); await P.waitForTimeout(600);
  ok((await P.$$('.rp-card.recent .rp-m.l')).length === 0 && (await P.$$('.rp-card.recent .rp-m.w')).length > 0, '승리만 거르기');
  await P.click('[data-a=meTab][data-t=ana]'); await P.waitForTimeout(800);
  ok(!!(await P.$('.rp-card.sty .rp-sb')) && !!(await P.$('.rp-map i.me')) && !!(await P.$('.rp-dd')), '플레이스타일: 비중 막대 · 리그 지도(나) · 딜 구성');
  ok((await P.$$('.rp-dsh span')).length === 13 && /±/.test(await P.$eval('.rp-dsk', (e) => e.innerText)), '분포·기복: 히스토그램 13칸 · 평균±편차');
  await P.click('[data-a=meTab][data-t=champ]'); await P.waitForTimeout(800);
  ok(!!(await P.$('.rp-bld .rp-bch button.on')), '챔피언 탭: 빌드 분석(챔피언 고르기)');
  await P.evaluate((id) => { const x = document.createElement('button'); x.dataset.a = 'matchDetail'; x.dataset.id = id; document.body.appendChild(x); x.click(); }, mid); await P.waitForTimeout(800);
  ok((await P.$$('.md-ana .md-ln')).length === 5 && (await P.$$('.md-ana .md-rk')).length === 10, '경기 상세: 라인 맞대결 5 · 인분 순위 10');
  await P.keyboard.press('Escape');
  await H.open(P, 'champs', 1200);
  await P.click('[data-a=chView][data-v=meta]'); await P.waitForTimeout(800);
  ok((await P.$$('.mt-k')).length === 5 && (await P.$$('.mt-inf>div')).length === 5 && !!(await P.$('.mt-line polyline')), '리그 메타: 지표 5 · 라인 영향력 5 · 적중률 추이');
  await H.open(P, 'players/vs/' + pid + '/' + pid2, 1200);
  ok(!!(await P.$('.vs-rad polygon.pa')) && !!(await P.$('.vs-rad polygon.pb')), '두 선수 비교: 레이더 겹쳐 보기');
  ok(/평균 인분/.test(await P.$eval('.vs-cmp', (e) => e.innerText)) && !!(await P.$('.vs-same')), '리플레이 지표 비교 · 같은 챔피언 성적');
  ok(!P.errs.length, '오류 없음 ' + P.errs.join(' | '));
  await b.close();
})();
