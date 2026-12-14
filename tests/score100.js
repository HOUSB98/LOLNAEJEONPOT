// 라인 점수 100점 만점(2026-12-14, 예전 20점): 옛 문서(20점 기준, 표시 없음)와 새 문서(100점 기준, sc100/s100)가 섞여도
// 예상 승률·MMR·OVR·예측 보정이 예전과 똑같은지, 화면 값은 ×5로 보이는지, 관리 화면 입력·저장이 100점 기준 + sc100 표시로 되는지
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const path = require('path'), url = require('url');
(async () => {
  const { compute, calibrate, evalLineup, initMmr, ovrOf, normP, normSnap, normLog } = await import(url.pathToFileURL(path.join(__dirname, '../js/stats.js')).href);
  const L = ['top', 'jg', 'mid', 'adc', 'sup'];
  let z = 7; const rnd = () => (z = (z * 16807) % 2147483647) / 2147483647;
  const old = Array.from({ length: 16 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, scores: Object.fromEntries(L.map((l) => [l, Math.round(rnd() * 40) / 2])) }));
  const neu = old.map((p) => ({ ...p, scores: Object.fromEntries(L.map((l) => [l, p.scores[l] * 5])), sc100: true }));
  const mix = old.map((p, i) => (i % 2 ? neu[i] : p));
  const ms = Array.from({ length: 120 }, (_, k) => { const ids = old.map((p) => p.id).sort(() => rnd() - 0.5); return { id: 'm' + k, at: 1.7e12 + k * 1e6, blue: ids.slice(0, 5), red: ids.slice(5, 10), winner: rnd() < 0.5 ? 'blue' : 'red' }; });
  // 옛 경기 몇 개는 저장된 팀 점수(snap, 20점 기준)가 있고, 새 경기는 100점 기준(s100)
  const sum = (ps, ids) => ids.reduce((s, id, i) => s + ps.find((p) => p.id === id).scores[L[i]], 0);
  const msOld = ms.map((m, k) => (k % 3 ? m : { ...m, snap: { bs: sum(old, m.blue), rs: sum(old, m.red), pBlue: 0.5 } }));
  const msNew = ms.map((m, k) => (k % 3 ? m : { ...m, snap: { bs: sum(neu, m.blue), rs: sum(neu, m.red), pBlue: 0.5, s100: true } }));
  const cfg = { scale: 23.5 };
  const A = compute(old, msOld, cfg), B = compute(neu, msNew, cfg), C = compute(mix, msOld, cfg);
  const same = (x, y) => Math.abs(x - y) < 1e-9;
  ok(old.every((p) => same(A.P[p.id].mmr, B.P[p.id].mmr) && same(A.P[p.id].mmr, C.P[p.id].mmr)), 'MMR: 옛 문서·새 문서·섞인 문서 모두 같음');
  ok(old.every((p) => A.P[p.id].ovr === B.P[p.id].ovr && A.P[p.id].ovr === C.P[p.id].ovr), 'OVR: 모두 같음');
  ok(old.every((p) => initMmr(p) === initMmr(neu.find((q) => q.id === p.id))), '시작 MMR(라인 점수 평균 식): 같음');
  ok(ms.every((m) => same(A.MI[m.id].pBlue, B.MI[m.id].pBlue) && same(A.MI[m.id].pBlue, C.MI[m.id].pBlue)), '경기별 예상 승률: 같음');
  ok(ms.every((m) => same(A.MI[m.id].bs * 1, B.MI[m.id].bs) && same(B.MI[m.id].bs, C.MI[m.id].bs)), '경기별 팀 점수 합: 모두 100점 기준(옛 snap도 ×5)');
  ok(same(A.MI.m1.bs, sum(neu, ms[1].blue)), '팀 점수 합(snap 없는 경기) = 100점 기준 합');
  const ca = calibrate(A), cb = calibrate(B);
  ok(ca.best === cb.best && same(ca.cur.loss, cb.cur.loss), `예측 보정 추천 스케일·손실 같음(${ca.best})`);
  const e1 = evalLineup(ms[0].blue, ms[0].red, A), e2 = evalLineup(ms[0].blue, ms[0].red, C);
  ok(same(e1.pBlue, e2.pBlue) && same(e1.bs, sum(neu, ms[0].blue)), '오늘의 내전 라인업 예상 승률 같음, 점수는 100점 기준');
  ok(A.P.p0.p.scores.top === old[0].scores.top * 5 && A.P.p0.p.sc100, '화면용 선수 점수(s.p) = 100점 기준');
  ok(normP(neu[0]) === neu[0] && normSnap({ bs: 50, rs: 40 }).bs === 250 && normLog([{ from: 10, to: 12 }])[0].to === 60 && normLog([{ from: 50, to: 60, s100: true }])[0].to === 60, '변환 함수: 옛 값만 ×5, 새 값은 그대로');
  ok(ovrOf(neu[3], 1300) === ovrOf(old[3], 1300), 'ovrOf 같음');

  // 화면: 관리 > 선수 관리 표, 상세 창(옛 문서 → 100점 기준으로 보이고, 저장하면 sc100)
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const P = Object.fromEntries(seed.players.map((p) => [p.id, p]));
  const W = await client(b, be, 'WORK', 'A');
  const errs = []; W.on('pageerror', (e) => errs.push(e.message));
  await open(W, 'admin', 1000);
  await W.evaluate(() => document.querySelector('[data-a=admTab][data-t=players],[data-a=admTab][data-tab=players]')?.click()); await W.waitForTimeout(500);
  const cell = await W.$eval('#sc-p0-top', (e) => [e.max, +e.value]);
  ok(cell[0] === '100' && cell[1] === P.p0.scores.top * 5, `표 입력칸 최대 100, 옛 점수 ×5로 보임(${cell[1]})`);
  await W.click('[data-a=admUnlock]'); await W.waitForSelector('#pin'); await W.fill('#pin', '1234'); await W.press('#pin', 'Enter'); await W.waitForTimeout(800);
  await W.fill('#sc-p0-top', '87.5'); await W.press('#sc-p0-top', 'Tab'); await W.waitForTimeout(800);
  const d0 = be.db.players.p0;
  ok(d0.sc100 === true && d0.scores.top === 87.5 && d0.scores.mid === P.p0.scores.mid * 5, `표에서 87.5 저장 → sc100, 다른 라인도 100점 기준으로(미드 ${d0.scores.mid})`);
  const log = (be.db.meta.scorelog?.items || []).slice(-1)[0];
  ok(log && log.s100 === true && log.from === P.p0.scores.top * 5 && log.to === 87.5, '변경 기록도 100점 기준(s100): ' + JSON.stringify(log && { from: log.from, to: log.to }));
  await W.fill('#sc-p0-jg', '130'); await W.press('#sc-p0-jg', 'Tab'); await W.waitForTimeout(800);
  ok(be.db.players.p0.scores.jg === 100, '100 넘게 넣으면 100으로');
  // 상세 창: 바꾸지 않고 저장해도 점수 의미(MMR)가 그대로
  await W.click('[data-a=plEdit][data-id="p1"]'); await W.waitForSelector('#plf');
  const f = await W.$eval('#plf input[name=s_top]', (e) => [e.max, +e.value]);
  ok(f[0] === '100' && f[1] === P.p1.scores.top * 5, `상세 창 입력 최대 100, 옛 점수 ×5(${f[1]})`);
  const mmr0 = await W.evaluate(() => import('/js/core.js').then(({ S }) => S.st.P.p1.mmr));
  await W.click('#plf .btn.pri'); await W.waitForTimeout(900);
  const d1 = be.db.players.p1;
  ok(d1.sc100 === true && L.every((l) => d1.scores[l] === P.p1.scores[l] * 5), '상세 창 저장 → sc100 + 100점 기준 값');
  const mmr1 = await W.evaluate(() => import('/js/core.js').then(({ S }) => S.st.P.p1.mmr));
  ok(Math.abs(mmr0 - mmr1) < 1e-9, `저장 전후 MMR 같음(${Math.round(mmr0)})`);
  ok(!errs.length, '페이지 오류 없음 ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
