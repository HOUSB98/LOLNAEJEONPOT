// 라인 점수 최대(2026-12-14 20→30점, 2026-12-15 기본 50점·관리 화면에서 설정): 점수 숫자는 그대로, 점수 크기에 따른 기준(문턱·스케일·시작 MMR·옛 스냅샷)은 최대 점수에 맞춰 늘린다.
// 잠깐 100점 기준으로 저장됐던 문서(선수 sc100, 경기 snap.s100, 변경 기록 s100)는 ÷5로 읽어 예전 문서와 MMR·OVR·예상 승률이 같고,
// 관리 표·상세 창 입력은 최대 30, 다시 저장하면 sc100 표시가 풀린다.
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const path = require('path'), url = require('url');
(async () => {
  const { compute, calibrate, initMmr, ovrOf, normP, normSnap, normLog, SC_MAX, sk, effScale, winProb } = await import(url.pathToFileURL(path.join(__dirname, '../js/stats.js')).href);
  const L = ['top', 'jg', 'mid', 'adc', 'sup'];
  let z = 7; const rnd = () => (z = (z * 16807) % 2147483647) / 2147483647;
  const old = Array.from({ length: 16 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, scores: Object.fromEntries(L.map((l) => [l, Math.round(rnd() * 40) / 2])) }));
  const h100 = old.map((p, i) => (i % 2 ? { ...p, scores: Object.fromEntries(L.map((l) => [l, p.scores[l] * 5])), sc100: true } : p));
  const ms = Array.from({ length: 120 }, (_, k) => { const ids = old.map((p) => p.id).sort(() => rnd() - 0.5); return { id: 'm' + k, at: 1.7e12 + k * 1e6, blue: ids.slice(0, 5), red: ids.slice(5, 10), winner: rnd() < 0.5 ? 'blue' : 'red' }; });
  const sum = (ids) => ids.reduce((s, id, i) => s + old.find((p) => p.id === id).scores[L[i]], 0);
  const msA = ms.map((m, k) => (k % 3 ? m : { ...m, snap: { bs: sum(m.blue), rs: sum(m.red), pBlue: 0.5 } }));
  const msB = ms.map((m, k) => (k % 3 ? m : { ...m, snap: { bs: sum(m.blue) * 5, rs: sum(m.red) * 5, pBlue: 0.5, s100: true } }));
  const A = compute(old, msA, { scale: 23.5 }), B = compute(h100, msB, { scale: 23.5 });
  const same = (x, y) => Math.abs(x - y) < 1e-9;
  ok(SC_MAX === 50, '기본 최대 50점(2026-12-15, 관리 화면에서 바꿀 수 있음)');
  ok(old.every((p) => same(A.P[p.id].mmr, B.P[p.id].mmr) && A.P[p.id].ovr === B.P[p.id].ovr), 'MMR·OVR: 예전 문서와 100점 기준 문서(÷5)가 같음');
  ok(ms.every((m) => same(A.MI[m.id].pBlue, B.MI[m.id].pBlue) && same(A.MI[m.id].bs, B.MI[m.id].bs)), '경기별 예상 승률·팀 점수 합 같음');
  ok(calibrate(A).best === calibrate(B).best, '예측 보정 같음');
  ok(old.every((p, i) => initMmr(p) === initMmr(h100[i])) && ovrOf(old[1], 1300) === ovrOf(h100[1], 1300), '시작 MMR·ovrOf 같음');
  ok(A.P.p0.p.scores.top === old[0].scores.top && B.P.p1.p.scores.top === old[1].scores.top && B.P.p1.p.sc100 === false, '화면용 점수 = 예전 숫자 그대로');
  ok(normP(old[0]) === old[0] && normSnap({ bs: 50, sm: 50 }).bs === 50 && normSnap({ bs: 20 }).bs === 50 && normSnap({ bs: 250, s100: true }).bs === 125 && normLog([{ from: 60, to: 63, s100: true }])[0].to === 12.6 && normLog([{ from: 10, to: 12 }])[0].to === 12, '변환: 100점 표시는 ÷5, 표시 없는 옛 스냅샷은 20점 기준 → 50점 기준(×2.5)');
  ok(sk(4) === 10 && sk(3) === 7.5 && effScale(23.5) === 58.75 && effScale(58.75, 50) === 58.75 && A.cfg.scale === 58.75, '점수 기준값은 최대 점수에 맞춤(4점→10점, 스케일 23.5→58.75)');
  ok(Math.abs(winProb(25, 58.75) - winProb(10, 23.5)) < 1e-9, '50점 만점 25점 차 = 예전 20점 만점 10점 차와 같은 예상 승률');
  ok(initMmr({ scores: { top: 25, jg: 25, mid: 25, adc: 25, sup: 25 } }) === 1300 && initMmr({ scores: { top: 10, jg: 10, mid: 10, adc: 10, sup: 10 } }) === 1060, '시작 MMR: 평균 점수를 20점 기준으로 환산(50점 만점 25점 = 예전 10점 → 1300)');
  ok(ovrOf({ scores: { top: 30, jg: 30, mid: 30, adc: 0, sup: 0 } }, 1600) <= 100, 'OVR은 30점이어도 100을 넘지 않음');

  // 화면: 관리 > 선수 관리 표·상세 창
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const p2 = seed.players.find((p) => p.id === 'p2'), p2s = { ...p2.scores }; p2.scores = Object.fromEntries(Object.entries(p2s).map(([l, v]) => [l, v * 5])); p2.sc100 = true;
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const P = Object.fromEntries(seed.players.map((p) => [p.id, p]));
  const W = await client(b, be, 'WORK', 'A');
  const errs = []; W.on('pageerror', (e) => errs.push(e.message));
  await open(W, 'admin', 1000);
  await W.evaluate(() => document.querySelector('[data-a=admTab][data-t=players],[data-a=admTab][data-tab=players]')?.click()); await W.waitForTimeout(500);
  const cell = await W.$eval('#sc-p0-top', (e) => [e.max, +e.value]), c2 = await W.$eval('#sc-p2-top', (e) => +e.value);
  ok(cell[0] === '50' && cell[1] === P.p0.scores.top, `표 입력칸 최대 50, 점수 그대로(${cell[1]})`);
  ok(c2 === p2s.top, `100점 기준으로 저장됐던 선수는 ÷5로 보임(${c2})`);
  await W.click('[data-a=admUnlock]'); await W.waitForSelector('#pin'); await W.fill('#pin', '1234'); await W.press('#pin', 'Enter'); await W.waitForTimeout(800);
  await W.fill('#sc-p0-top', '27.5'); await W.press('#sc-p0-top', 'Tab'); await W.waitForTimeout(800);
  ok(be.db.players.p0.scores.top === 27.5 && be.db.players.p0.scores.mid === P.p0.scores.mid && !be.db.players.p0.sc100, '표에서 27.5 저장(20 넘어도 됨), 다른 라인 그대로');
  await W.fill('#sc-p0-jg', '55'); await W.press('#sc-p0-jg', 'Tab'); await W.waitForTimeout(800);
  ok(be.db.players.p0.scores.jg === 50, '50 넘게 넣으면 50으로');
  await W.fill('#sc-p2-jg', '22'); await W.press('#sc-p2-jg', 'Tab'); await W.waitForTimeout(800);
  const d2 = be.db.players.p2;
  ok(d2.sc100 === false && d2.scores.jg === 22 && d2.scores.top === p2s.top, '100점 기준 문서를 고치면 표시가 풀리고 다른 라인은 ÷5 값으로');
  const log = (be.db.meta.scorelog?.items || []).slice(-1)[0];
  ok(log && log.from === p2s.jg && log.to === 22 && !log.s100, '변경 기록: 예전 기준 숫자: ' + JSON.stringify(log && { from: log.from, to: log.to }));
  { // 표 안쪽을 내린 채 고쳐도(저장 → 다시 그림) 스크롤 위치·화면이 그대로
    const y0 = await W.evaluate(() => { const c = document.querySelector('.tw.scw'); c.scrollTop = 400; return [c.scrollTop, scrollY]; });
    await W.fill('#sc-p12-mid', '9'); await W.evaluate(() => { const e = document.getElementById('sc-p12-mid'); e.blur(); }); await W.waitForTimeout(900);
    const y1 = await W.evaluate(() => [document.querySelector('.tw.scw').scrollTop, scrollY]);
    ok(be.db.players.p12.scores.mid === 9 && y1[0] === y0[0] && y1[1] === y0[1], `점수를 고쳐도 표 스크롤 고정(${y0} → ${y1})`);
  }
  await W.click('[data-a=plEdit][data-id="p1"]'); await W.waitForSelector('#plf');
  const f = await W.$eval('#plf input[name=s_top]', (e) => [e.max, +e.value]);
  ok(f[0] === '50' && f[1] === P.p1.scores.top, `상세 창 입력 최대 50, 점수 그대로(${f[1]})`);
  const mmr0 = await W.evaluate(() => import('/js/core.js').then(({ S }) => S.st.P.p1.mmr));
  await W.click('#plf .btn.pri'); await W.waitForTimeout(900);
  const mmr1 = await W.evaluate(() => import('/js/core.js').then(({ S }) => S.st.P.p1.mmr));
  ok(L.every((l) => be.db.players.p1.scores[l] === P.p1.scores[l]) && same(mmr0, mmr1), '상세 창 저장: 점수·MMR 그대로');
  ok(!errs.length, '페이지 오류 없음 ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
