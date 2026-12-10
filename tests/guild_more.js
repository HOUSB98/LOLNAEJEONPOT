// 문파 추가 콘텐츠(2026-11-30): 주간 문파 퀘스트(게시판 고정·매주 다른 5개) · 영역전 무림 지도(중립 땅부터 넓히고 다 차면 상대 땅 탈취, 본산은 못 빼앗음) · 휴대폰 화면
// 2026-12-10: 문파 상점·금고·천운 복권·상점 효과(현상금·칭호·요새·수련장) 없앰 → 퀘스트는 보상 없이 진행도·달성만, 영역전은 요새 없이
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); A.on('dialog', (d) => d.accept()); await A.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'rank', 900);
  const G = await A.evaluate(async () => {
    const { S } = await import('/js/core.js'); const g = await import('/js/guild.js');
    await g.createGuilds(g.balance(Object.keys(S.store.data.players)));
    S.admin = true;
    const P = Object.values(S.store.data.players); return { j: P.filter((p) => p.guild === 'j').map((p) => p.id), m: P.filter((p) => p.guild === 'm').map((p) => p.id), t0: S.store.data.meta.guild.at };
  });
  // 창설 뒤 정마대전 42판(정파 40승·마교 2승). 정파는 매판 10킬 0데스·딜 7.5만·시야 50 → 이번 주 퀘스트를 모두 깰 만큼
  await A.evaluate(async ({ j, m, t0 }) => {
    const { S } = await import('/js/core.js');
    await S.store.bulk(async () => { for (let i = 0; i < 42; i++) {
      const blue = j.slice(0, 5), red = m.slice(0, 5), win = i < 40 ? 'blue' : 'red', kda = {}, stats = {};
      for (const id of blue) { kda[id] = win === 'blue' ? [10, 0, 6] : [1, 5, 1]; stats[id] = { dmg: 75000, vis: 50, gold: 12000, cs: 200, taken: 20000 }; }
      for (const id of red) { kda[id] = [1, 6, 1]; stats[id] = { dmg: 15000, vis: 20, gold: 9000, cs: 150, taken: 25000 }; }
      await S.store.put('matches', 'qw' + i, { at: t0 + 10 + i * 10, seq: 900 + i, seriesId: 'qs' + i, blue, red, winner: win, champs: { blue: ['아리', '리신', '가렌', '징크스', '쓰레쉬'], red: ['아리', '리신', '가렌', '징크스', '쓰레쉬'] }, bans: { blue: [], red: [] }, kda, stats, dur: 30 * 60000 });
    } });
  }, G);
  await A.waitForTimeout(1200);
  // 1) 퀘스트 고르기: 매주 5개 · 다음 주와 겹치지 않음 · 목표 95~115% · 모두 같은 결과
  const qp = await A.evaluate(async () => {
    const q = await import('/js/guildq.js'), wk = q.wkKey(Date.now()), nx = q.wkKey(q.wkStart(wk) + 8 * 864e5), a = q.questPlan(wk), c = q.questPlan(nx);
    const byId = Object.fromEntries(q.QUESTS.map((x) => [x.id, x]));
    return { n: a.length, uniq: new Set(a.map((x) => x.id)).size, overlap: a.filter((x) => c.some((y) => y.id === x.id)).length, inRange: a.every((x) => { const b = byId[x.id].base, d = byId[x.id].kind === 'kda' ? 0.1 : byId[x.id].kind === 'vis' ? 100 : 1; return x.T >= b * 0.95 - d && x.T <= b * 1.15 + d; }) /* 반올림 한 칸 허용(예: 노데스 6×1.15=6.9 → 7) */, same: JSON.stringify(a) === JSON.stringify(q.questPlan(wk)), pool: q.QUESTS.length };
  });
  ok(qp.n === 5 && qp.uniq === 5 && qp.pool === 11, `이번 주 퀘스트 5개(목록 11개 중): ${JSON.stringify(qp)}`);
  ok(qp.overlap === 0 && qp.inRange && qp.same, '다음 주 퀘스트는 이번 주와 하나도 안 겹침 · 목표는 기준의 95~115% · 누가 봐도 같은 결과');
  // 2) 진행도·달성(보상·금고 없음)
  const qs = await A.evaluate(async () => { const q = await import('/js/guildq.js'), sj = q.questState('j'), sm = q.questState('m'); return { jn: sj.n, all: sj.all, mn: sm.n }; });
  ok(qs.jn === 5 && qs.all && qs.mn < 5, `정파 5/5 달성 · 마교 ${qs.mn}/5`);
  await open(A, 'jeongpa', 1500);
  const pn = await A.evaluate(() => ({ li: document.querySelectorAll('.gp-bd .gq-l li').length, done: document.querySelectorAll('.gp-bd .gq-l li.done').length, n: document.querySelector('.gq-n')?.textContent, f: document.querySelector('.gq-f')?.innerText || '' }));
  ok(pn.li === 5 && pn.done === 5 && pn.n === '5/5' && /모두 달성/.test(pn.f) && !(await A.evaluate(() => /냥|금고/.test(document.querySelector('.gq')?.innerText || ''))), '정파 게시판 맨 위에 이번 주 퀘스트 5개 고정(모두 달성 표시, 냥·금고 글자 없음): ' + JSON.stringify(pn));
  // 5) 영역전 무림 지도: 지금까지 정마대전 44판(정파 40승 → 마교 2승 → 정파 2승)
  const w1 = await A.evaluate(async () => { const x = await import('/js/guildx.js'), T = x.terr(); return { c: T.count, ev: T.ev.map((e) => e.kind + ':' + e.g).join(','), cap: [T.owner[0], T.owner[3]] }; });
  const kinds = w1.ev.split(',');
  ok(w1.c.j + w1.c.m + w1.c.n === 24 && w1.c.n === 0 && w1.cap.join() === 'j,m' && kinds.slice(0, 18).every((k) => k === 'take:j') && kinds[18] === 'seize:j' && kinds.slice(40, 42).every((k) => k === 'seize:m'), `지도 24곳: 정파가 중립 18곳 먼저 → 다 차면 마교 땅 탈취 · 본산은 그대로 · 마교도 이기면 탈취: ${JSON.stringify(w1.c)}`);
  ok(kinds.slice(20, 40).every((k) => k === 'hold:j'), '마교 땅이 본산만 남으면 정파가 이겨도 더 넓힐 땅 없음(본산은 못 빼앗음)');
  await open(A, 'gterr', 1500);
  const tr = await A.evaluate(() => ({ regions: document.querySelectorAll('.gm-hit').length, castles: document.querySelectorAll('.gm-cs').length + document.querySelectorAll('.gm-flag').length, cj: document.querySelectorAll('.gm-cs[href*="castle-j"]').length, cm: document.querySelectorAll('.gm-cs[href*="castle-m"]').length, img: document.querySelector('.gm-map image')?.getAttribute('href'), j: document.querySelectorAll('.gm-r.o-j').length, m: document.querySelectorAll('.gm-r.o-m').length, wall: document.querySelectorAll('.gm-wall').length, front: (document.querySelector('.gm-front')?.getAttribute('d') || '').split('M').length - 1, hj: [...document.querySelectorAll('.gm-hj')].map((e) => e.textContent).join(), last: !!document.querySelector('.gm-last'), log: document.querySelectorAll('.tr-log li').length, sub: document.querySelector('.subnav a.on')?.textContent, title: document.title }));
  ok(tr.regions === 24 && tr.castles === 24 && tr.j + tr.m === 24 && tr.cj === tr.j && tr.cm === tr.m && tr.img === 'img/gmap.webp' && tr.hj === '華山,天魔', `무림 지도 그림 위: 지역 24곳 · 땅마다 문파 성 그림 · 본산(華山·天魔), 주인 색: ${JSON.stringify(tr)}`);
  ok(tr.wall === 0 && tr.front > 0 && tr.last && tr.log === 24 && tr.sub === '영역전' && tr.title === '영역전 · NAEJEONPOT', '요새 없음(상점과 함께 없앰) · 두 문파 경계선 · 마지막으로 바뀐 땅 강조 · 전황 기록(최근 24) · 위쪽 탭 · 탭 제목');
  // 6) 휴대폰: 가로 넘침 없음
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) });
  for (const h of ['gterr', 'jeongpa']) { await open(M, h, 1400); const w = await M.evaluate(() => document.documentElement.scrollWidth); ok(w <= 361, `휴대폰 ${h} 가로 넘침 없음(${w})`); }
  ok(await M.evaluate(() => { const n = document.querySelector('.subnav'), r = n.getBoundingClientRect(); return n.scrollWidth <= n.clientWidth + 1 && [...n.querySelectorAll('a')].every((a) => { const b = a.getBoundingClientRect(); return b.left >= r.left - 1 && b.right <= r.right + 1; }); }), '휴대폰 문파 위쪽 탭 4개가 잘리지 않음');
  const errs = [...A.errs, ...M.errs]; console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
