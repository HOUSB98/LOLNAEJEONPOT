// 문파 추가 콘텐츠(2026-11-30): 주간 문파 퀘스트(게시판 고정·매주 다른 5개·달성 보상 금고) · 천운 복권(확률 공개·하루 10장·당첨금 금고)
// · 새 상점 아이템(현상금·문파 칭호·요새·수련장) · 영역전 무림 지도(중립 땅부터 넓히고 다 차면 상대 땅 탈취, 본산·요새는 못 빼앗음) · 휴대폰 화면
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); A.on('dialog', (d) => d.accept()); await A.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'rank', 900);
  const G = await A.evaluate(async () => {
    const { S } = await import('/js/core.js'); const g = await import('/js/guild.js');
    await g.createGuilds(g.balance(Object.keys(S.store.data.players))); await S.store.patch('meta', 'guild', { aq: { [g.curQ()]: { j: 300000, m: 300000 } } });
    localStorage.setItem('naejeon:pop:guild-open', '1'); localStorage.setItem('naejeon:pop:guild-open2', '1'); S.admin = true;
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
  // 2) 진행도·달성·보상 → 금고
  const qs = await A.evaluate(async () => { const q = await import('/js/guildq.js'), g = await import('/js/guild.js'), sj = q.questState('j'), sm = q.questState('m'), T = g.treasury(); return { jn: sj.n, all: sj.all, earned: sj.earned, mn: sm.n, quest: T.j.quest, week: T.j.week, sum: sj.list.reduce((a, x) => a + x.reward, 0), bonus: q.ALL_BONUS }; });
  ok(qs.jn === 5 && qs.all && qs.earned === qs.sum + qs.bonus, `정파 5/5 달성 → 보상 합 + 모두 달성 보너스 = ${qs.earned}냥`);
  ok(qs.quest === qs.earned && qs.mn < 5, `금고 수입에 퀘스트 보상 반영(${qs.quest}냥), 마교는 ${qs.mn}/5`);
  await open(A, 'jeongpa', 1500);
  const pn = await A.evaluate(() => ({ li: document.querySelectorAll('.gp-bd .gq-l li').length, done: document.querySelectorAll('.gp-bd .gq-l li.done').length, n: document.querySelector('.gq-n')?.textContent, f: document.querySelector('.gq-f')?.innerText || '' }));
  ok(pn.li === 5 && pn.done === 5 && pn.n === '5/5' && /모두 달성/.test(pn.f), '정파 게시판 맨 위에 이번 주 퀘스트 5개 고정(모두 달성 표시): ' + JSON.stringify(pn));
  // 3) 천운 복권: 확률 공개 · 1등(암호 난수를 0으로 고정) → 당첨금 금고 · 하루 10장
  await open(A, 'gshop', 1500);
  const odds = await A.$$eval('.lt-odds tbody tr', (x) => x.map((r) => r.innerText.replace(/\s+/g, ' ')));
  ok(odds.length === 6 && /1등 100,000냥 0.1%/.test(odds[0]) && /2등 30,000냥 0.4%/.test(odds[1]) && /3등 10,000냥 2.5%/.test(odds[2]) && /4등 1,000냥 7%/.test(odds[3]) && /5등 100냥 39%/.test(odds[4]) && /꽝 — 51%/.test(odds[5]), '복권 확률표 공개(1등 0.1·2등 0.4·3등 2.5·4등 7·5등 39·꽝 51%): ' + odds.join(' | '));
  const bal = () => A.evaluate(async () => (await import('/js/guild.js')).treasury().j);
  const t1 = await bal();
  await A.evaluate(() => { crypto.getRandomValues = (a) => { a[0] = 0; return a; }; });
  await A.click('[data-a=ltBuy][data-g=j]'); await A.waitForTimeout(1500);
  const t2 = await bal(), lt = Object.values(be.db.glotto || {});
  ok(t2.bal - t1.bal === 100000 - 1000 && t2.lotto === 100000 && lt.length === 1 && lt[0].rank === 1, `1등 당첨: 금고 +100,000 −1,000(${t1.bal} → ${t2.bal}), 추첨 기록`);
  ok(/1등/.test(await A.$eval('.lt-res', (e) => e.innerText)) && Object.values(be.db.chat).some((c) => /천운 복권 1등/.test(c.t)), '결과 창(1등) + 채팅 알림');
  await A.evaluate(() => document.querySelector('#modal.on [data-a=close]')?.click());
  await A.evaluate(async () => { const { S } = await import('/js/core.js'); const { dayKey } = await import('/js/stats.js'); await S.store.patch('meta', 'guild', { lt: { d: dayKey(Date.now()), j: 10, m: 0 } }); }); await A.waitForTimeout(600);
  ok(await A.evaluate(() => document.querySelector('[data-a=ltBuy][data-g=j]').disabled && !document.querySelector('[data-a=ltBuy][data-g=m]').disabled && /10\/10/.test(document.querySelector('[data-a=ltBuy][data-g=j]').innerText)), '하루 10장: 다 산 문파는 버튼 잠김(10/10), 다른 문파는 그대로');
  // 4) 새 상점 아이템
  const buy = async (id) => { await A.evaluate((id) => document.querySelector(`[data-a=gsBuy][data-i=${id}][data-g=j]`).click(), id); await A.waitForTimeout(500); };
  await buy('bounty'); await A.waitForSelector('.gs-pick button'); const foe = await A.$eval('.gs-pick button', (e) => e.dataset.id); await A.click('.gs-pick button'); await A.waitForTimeout(1200);
  ok(G.m.includes(foe) && be.db.meta.guild.fx.j.bounty.id === foe && (be.db.meta.guild.bh || []).length === 1, '현상금: 상대 문파원만 고를 수 있고 48시간 걸림(기록 남음)');
  await buy('title'); await A.waitForSelector('#gsask-t'); await A.fill('#gsask-t', '검의 길을 걷는 자들'); await A.click('#gsask .btn'); await A.waitForTimeout(1200);
  ok(be.db.meta.guild.fx.j.title.t === '검의 길을 걷는 자', '문파 칭호: 10자까지 · 7일');
  for (let i = 0; i < 3; i++) await buy('dojo'), await A.waitForTimeout(700);
  ok(be.db.meta.guild.fx.j.dojo === 3 && await A.evaluate(() => document.querySelector('[data-a=gsBuy][data-i=dojo][data-g=j]').disabled), '수련장 확장: 3단계까지, 그다음은 버튼 잠김');
  // 요새: 마교 본산(천마신교)과 맞닿은 정파 땅 하나를 고른다(본산은 목록에 없음)
  const fortCand = await A.evaluate(async () => { const g = await import('/js/gmap.js'), x = await import('/js/guildx.js'), T = x.terr(), G = g.geo(), m0 = g.regionIdx('r3'); return [...G.adj[m0]].filter((i) => T.owner[i] === 'j').map((i) => g.regionId(i)); });
  await buy('fort'); await A.waitForSelector('.gs-pick button'); const picks = await A.$$eval('.gs-pick button', (x) => x.map((e) => e.dataset.id));
  const fort = fortCand.find((r) => picks.includes(r)); await A.click(`.gs-pick button[data-id="${fort}"]`); await A.waitForTimeout(1200);
  ok(!!fort && !picks.includes('r0') && (be.db.meta.guild.fx.j.forts || []).some((f) => f.r === fort && f.at > 0), `요새 건설: 우리 땅 골라 요새(${fort}), 본산은 목록에 없음`);
  // 현상금 보너스: 걸린 사람이 정파가 있는 팀에 지면 정파 +1,000(한 번)
  const bq0 = (await bal()).bounty;
  await A.evaluate(async ({ j, m, foe }) => { const { S } = await import('/js/core.js'); const red = [foe, ...m.filter((x) => x !== foe).slice(0, 4)]; for (const k of [0, 1]) await S.store.put('matches', 'bty' + k, { at: Date.now() + 5000 + k * 1000, seq: 990 + k, seriesId: 'bt' + k, blue: j.slice(0, 5), red, winner: 'blue', champs: { blue: [], red: [] }, bans: { blue: [], red: [] } }); }, { ...G, foe });
  await A.waitForTimeout(1000);
  ok((await bal()).bounty - bq0 === 1000, '현상금: 걸린 사람을 이기면 정파 금고 +1,000냥(두 번 이겨도 한 번만)');
  // 효과 표시
  await open(A, 'jeongpa', 1500);
  const ef = await A.evaluate(() => ({ dojo: document.querySelector('.gd-hero')?.classList.contains('dojo3'), ttl: document.querySelectorAll('.gm-c .gttl').length, txt: document.querySelector('.gm-c .gttl')?.textContent }));
  ok(ef.dojo && ef.ttl === document_count(G.j.length) && ef.txt === '검의 길을 걷는 자', `정파 화면: 수련장 3단계 현판 · 문도 ${ef.ttl}명 모두 칭호`);
  await open(A, 'magyo', 1500);
  ok(await A.evaluate((foe) => !!document.querySelector(`.gm-c[href="#/players/${foe}"] .gbty`), foe), '현상금이 걸린 사람 이름 옆에 💰');
  // 5) 영역전 무림 지도: 지금까지 정마대전 44판(정파 40승 → 마교 2승 → 정파 2승)
  const w1 = await A.evaluate(async () => { const x = await import('/js/guildx.js'), T = x.terr(); return { c: T.count, ev: T.ev.map((e) => e.kind + ':' + e.g).join(','), cap: [T.owner[0], T.owner[3]] }; });
  const kinds = w1.ev.split(',');
  ok(w1.c.j + w1.c.m + w1.c.n === 24 && w1.c.n === 0 && w1.cap.join() === 'j,m' && kinds.slice(0, 18).every((k) => k === 'take:j') && kinds[18] === 'seize:j' && kinds.slice(40, 42).every((k) => k === 'seize:m'), `지도 24곳: 정파가 중립 18곳 먼저 → 다 차면 마교 땅 탈취 · 본산은 그대로 · 마교도 이기면 탈취: ${JSON.stringify(w1.c)}`);
  ok(kinds.slice(20, 40).every((k) => k === 'hold:j'), '마교 땅이 본산만 남으면 정파가 이겨도 더 넓힐 땅 없음(본산은 못 빼앗음)');
  // 요새 뒤 마교 6연승: 천마신교와 맞닿은 정파 땅을 빼앗아 가도 요새 땅은 그대로(요새가 없었다면 빼앗겼을 땅)
  await A.evaluate(async ({ j, m }) => { const { S } = await import('/js/core.js'); for (let k = 0; k < 6; k++) await S.store.put('matches', 'mw' + k, { at: Date.now() + 9000 + k * 1000, seq: 995 + k, seriesId: 'mw' + k, blue: j.slice(0, 5), red: m.slice(0, 5), winner: 'red', champs: { blue: [], red: [] }, bans: { blue: [], red: [] } }); }, G);
  await A.waitForTimeout(1000);
  const w2 = await A.evaluate(async (fort) => { const { S } = await import('/js/core.js'), g = await import('/js/gmap.js'), x = await import('/js/guildx.js'), T = x.terr(), fi = g.regionIdx(fort); const fx = S.store.data.meta.guild.fx.j, keep = fx.forts; fx.forts = []; const noFort = g.simulate([...(await import('/js/guild.js')).gData('all').wars].reverse()); fx.forts = keep; return { own: T.owner[fi], noFort: noFort.owner[fi], m: T.count.m, last: T.ev.slice(-6).map((e) => e.kind).join() }; }, fort);
  ok(w2.own === 'j' && w2.noFort === 'm' && w2.m >= 7 && /seize/.test(w2.last), `요새 땅은 마교가 6연승해도 정파 땅(요새가 없으면 마교 땅): ${JSON.stringify(w2)}`);
  await open(A, 'gterr', 1500);
  const tr = await A.evaluate(() => ({ regions: document.querySelectorAll('.gm-hit').length, castles: document.querySelectorAll('.gm-cs').length + document.querySelectorAll('.gm-flag').length, cj: document.querySelectorAll('.gm-cs[href*="castle-j"]').length, cm: document.querySelectorAll('.gm-cs[href*="castle-m"]').length, img: document.querySelector('.gm-map image')?.getAttribute('href'), j: document.querySelectorAll('.gm-r.o-j').length, m: document.querySelectorAll('.gm-r.o-m').length, wall: document.querySelectorAll('.gm-wall').length, front: (document.querySelector('.gm-front')?.getAttribute('d') || '').split('M').length - 1, hj: [...document.querySelectorAll('.gm-hj')].map((e) => e.textContent).join(), last: !!document.querySelector('.gm-last'), log: document.querySelectorAll('.tr-log li').length, sub: document.querySelector('.subnav a.on')?.textContent, title: document.title }));
  ok(tr.regions === 24 && tr.castles === 24 && tr.j + tr.m === 24 && tr.cj === tr.j && tr.cm === tr.m && tr.img === 'img/gmap.webp' && tr.hj === '少林,天魔', `무림 지도 그림 위: 지역 24곳 · 땅마다 문파 성 그림 · 본산(少林·天魔), 주인 색: ${JSON.stringify(tr)}`);
  ok(tr.wall === 1 && tr.front > 0 && tr.last && tr.log === 24 && tr.sub === '영역전' && tr.title === '영역전 · NAEJEONPOT', '요새 성벽 표시 · 두 문파 경계선 · 마지막으로 바뀐 땅 강조 · 전황 기록(최근 24) · 위쪽 탭 · 탭 제목');
  // 6) 휴대폰: 가로 넘침 없음
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) });
  for (const h of ['gterr', 'gshop', 'jeongpa']) { await open(M, h, 1400); const w = await M.evaluate(() => document.documentElement.scrollWidth); ok(w <= 361, `휴대폰 ${h} 가로 넘침 없음(${w})`); }
  ok(await M.evaluate(() => { const n = document.querySelector('.subnav'), r = n.getBoundingClientRect(); return n.scrollWidth <= n.clientWidth + 1 && [...n.querySelectorAll('a')].every((a) => { const b = a.getBoundingClientRect(); return b.left >= r.left - 1 && b.right <= r.right + 1; }); }), '휴대폰 문파 위쪽 탭 5개가 잘리지 않음(두 줄)');
  const errs = [...A.errs, ...M.errs]; console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
  function document_count(n) { return n; }
})();
