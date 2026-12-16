// AI 팀 나누기 기준(2026-12-15, 관리 > 설정 settings.aiSplit): 탑·정글·미드·바텀(원딜·서폿 평균) 넷을 둘씩 묶어
// 한 팀은 앞 묶음, 다른 팀은 뒤 묶음이 강하게 엇갈리도록 나누고 그중 전체 점수 차 최소. 돌아가며 = 경기 수 % 3. 팀 구성 화면 바텀 점수 = 평균
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const path = require('path'), url = require('url');
(async () => {
  const { aiBalance, aiSplitNow, splitMsg, AI_SPLITS } = await import(url.pathToFileURL(path.join(__dirname, '../js/stats.js')).href);
  const sc = { a1: { adc: 40 }, a2: { adc: 20 }, u1: { sup: 40 }, u2: { sup: 22 }, t1: { top: 30 }, t2: { top: 10 }, j1: { jg: 25 }, j2: { jg: 25 }, m1: { mid: 20 }, m2: { mid: 30 } };
  const P = Object.fromEntries(Object.entries(sc).map(([id, s]) => [id, { p: { scores: s }, mmr: 1200 }]));
  const pairs = [['t1', 't2'], ['j1', 'j2'], ['m1', 'm2'], ['a1', 'a2'], ['u1', 'u2']];
  const unit = (team, g) => (g === 'bot' ? (P[team[3]].p.scores.adc + P[team[4]].p.scores.sup) / 2 : P[team[['top', 'jg', 'mid'].indexOf(g)]].p.scores[g]);
  for (const k of ['tj', 'tb', 'tm']) {
    const r = aiBalance(pairs, { P, cfg: { aiSplit: k }, matches: [] }), G = AI_SPLITS[k];
    const da = G[0].reduce((s, g) => s + unit(r.blue, g) - unit(r.red, g), 0), db = G[1].reduce((s, g) => s + unit(r.blue, g) - unit(r.red, g), 0);
    ok(r.split && !r.split.fail && da * db < 0 && Math.abs(da - r.split.da) < 1e-6, `${k}: 두 묶음 강한 팀이 엇갈림(바텀은 평균) da ${da} · db ${db} · ${splitMsg(r.split)}`);
  }
  ok(aiBalance(pairs, { P, cfg: {}, matches: [] }).split === undefined, '기준 없음: 예전 방식(바텀 합 먼저)');
  ok(['tj', 'tb', 'tm', 'tj'].every((k, n) => aiSplitNow({ cfg: { aiSplit: 'rot' }, matches: Array(n) }) === k), '돌아가며: 경기 수에 따라 ①→②→③→①');
  const same = { p: { scores: { top: 10, jg: 10, mid: 10, adc: 10, sup: 10 } }, mmr: 1200 }, P2 = Object.fromEntries('abcdefghij'.split('').map((x) => [x, same]));
  const f = aiBalance([['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'h'], ['i', 'j']], { P: P2, cfg: { aiSplit: 'tj' }, matches: [] });
  ok(f.split?.fail && /나눌 수 없어/.test(splitMsg(f.split)), '모두 같은 점수면 엇갈리게 못 나눔 → 점수 차만 맞추고 알림');

  // 화면: 관리 > 설정에서 기준 고르기 → 팀 구성하기 AI 추천 알림 · 바텀 점수 평균
  const b = await chromium.launch(); const seed = await makeSeed(b);
  for (const [id, s] of Object.entries(sc)) seed.players.push({ id, name: '선수' + id, scores: { top: 10, jg: 10, mid: 10, adc: 10, sup: 10, ...s }, mainLane: 'top' });
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'); const errs = []; A.on('pageerror', (e) => errs.push(e.message));
  await open(A, 'admin', 900);
  await A.evaluate(async () => { const { S } = await import('/js/core.js'); S.admin = true; document.querySelector('[data-a=admTab][data-t=play]')?.click(); }); await A.waitForTimeout(600);
  ok((await A.$$eval('[name=aiSplit] option', (o) => o.length)) === 5, '관리 > 내전: AI 팀 나누기 기준 5가지(없음·①·②·③·돌아가며)');
  await A.selectOption('[name=aiSplit]', 'tj'); await A.click('#cfgf .btn.pri'); await A.waitForTimeout(1200);
  ok(be.db.meta.settings.aiSplit === 'tj', '기준 저장(settings.aiSplit)');
  await open(A, 'today', 1200);
  await A.evaluate(async () => { const { refresh } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); setDraftTeams(['t1', 'j1', 'm1', 'a1', 'u1'], ['t2', 'j2', 'm2', 'a2', 'u2']); refresh(); }); await A.waitForTimeout(900);
  const lb = await A.$eval('.lb-mid', (e) => e.innerText.replace(/\s+/g, ' '));
  ok(/◀ 19\.0/.test(lb), '바텀 점수 차 = 원딜·서폿 평균 차이((80−42)/2 = 19): ' + lb);
  const bx = await A.$$eval('.lb-box', (e) => e.map((x) => ({ tot: x.querySelector('.lb-tot b')?.innerText, n: x.querySelectorAll('.slot').length, big: parseFloat(getComputedStyle(x.querySelector('.lb-tot b')).fontSize), small: parseFloat(getComputedStyle(x.querySelector('.sl-score')).fontSize) })));
  ok(bx.length === 2 && bx[0].tot === '40.0' && bx[1].tot === '21.0' && bx.every((x) => x.n === 2 && x.big > x.small * 1.5), '바텀 한 칸(블루·레드): 평균 크게(40.0 · 21.0), 원딜·서폿 두 자리 점수는 작게: ' + JSON.stringify(bx));
  await A.screenshot({ path: process.env.SHOT || '/dev/null', clip: await A.$eval('.lbot', (e) => { const r = e.getBoundingClientRect(); return { x: r.x - 10, y: r.y - 250, width: r.width + 20, height: r.height + 270 }; }) }).catch(() => {});
  await A.click('[data-a=tAi]'); await A.waitForTimeout(700);
  const t = await A.evaluate(() => [...document.querySelectorAll('.toast,#toast,.toasts *')].map((e) => e.innerText).join(' '));
  ok(/탑·정글 vs 미드·바텀 기준 · (블루|레드) 탑·정글 강세/.test(t), 'AI 추천 알림에 기준·강세 표시: ' + t.slice(0, 120));

  // 2026-12-16 기준 연결선: 10명이 차고 기준(tj)이 있으면 각 팀이 강한 묶음 두 칸이 빛나고 바깥 가장자리로 이어진 선
  await A.waitForTimeout(1200);
  const sp = await A.evaluate(() => ({ g: [...document.querySelectorAll('.arena>svg.sp-link .sp-g')].map((g) => g.classList[1]), on: [...document.querySelectorAll('.arena .sp-on')].map((e) => (e.classList.contains('lb-box') ? 'bot' : e.closest('.lrow').dataset.k) + ':' + (e.classList.contains('blue') ? 'b' : 'r')).sort(), sh: getComputedStyle(document.querySelector('.arena .sp-on')).boxShadow }));
  ok(sp.g.length === 2 && sp.g.includes('blue') && sp.g.includes('red') && sp.on.length === 4 && /rgb/.test(sp.sh), '엇갈린 강세: 두 팀 모두 강한 묶음 두 칸 빛 + 연결선 2개: ' + JSON.stringify(sp));
  const tjOk = ['l0', 'l1'].every((k) => sp.on.filter((x) => x.startsWith(k)).length === 1) && sp.on.some((x) => x.startsWith('l2')) && sp.on.some((x) => x.startsWith('bot'));
  ok(tjOk, '탑·정글 / 미드·바텀 묶음대로 칸이 빛남');
  if (process.env.SHOT2) await A.screenshot({ path: process.env.SHOT2, clip: await A.$eval('.arena', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 560) }; }) });
  // 한 팀이 두 묶음 다 강하면 그 팀의 더 강한 묶음 하나만
  await A.evaluate(async () => { const { refresh } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); setDraftTeams(['t1', 'j1', 'm2', 'a1', 'u1'], ['t2', 'j2', 'm1', 'a2', 'u2']); refresh(); }); await A.waitForTimeout(700);
  const one = await A.evaluate(() => ({ g: [...document.querySelectorAll('.arena>svg.sp-link .sp-g')].map((g) => g.classList[1]), on: document.querySelectorAll('.arena .sp-on.blue').length, r: document.querySelectorAll('.arena .sp-on.red').length }));
  ok(one.g.join() === 'blue' && one.on === 2 && one.r === 0, '한 팀이 두 묶음 다 강하면 그 팀 연결선 하나만: ' + JSON.stringify(one));
  // 기준 없음 → 표시 안 함
  be.db.meta.settings.aiSplit = ''; await A.evaluate(async () => { const { S, refresh } = await import('/js/core.js'); S.st.cfg.aiSplit = ''; refresh(); }); await A.waitForTimeout(500);
  ok(!(await A.$('.arena>svg.sp-link')) && !(await A.$('.arena .sp-on')), '기준이 없으면 연결선·빛 없음');
  ok(!errs.length, '오류 없음 ' + errs.join(' | '));
  await b.close();
})();
