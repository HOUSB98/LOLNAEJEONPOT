// 사이트 품질 묶음(2026-12-10)
//  · 내 알림(사이트 전체): 문파 이동(관리자)·라인 추첨 결과 → 받는 사람 알림 문서(mknt) · 오른쪽 위 종 버튼 숫자 · 종 창 목록 · 읽음
//    종 버튼 자리: PC는 검색 버튼 바로 왼쪽(겹침 없음), 휴대폰은 위쪽 줄(검색·채팅 버튼·접속자 표시와 겹치지 않음) · 로그아웃이면 숨김
//  · 지운 선수 흔적: 구매 주문 체결 상대·라이벌 표시·알림에서 빠짐
//  · 주가 기준값(fair)을 mkt/stock 에 기록(아무도 없을 때 Worker가 이 값으로 주가를 움직임)
//  · 시계 기준: 경매 마감 판단이 기기 시계가 아니라 서버 시각(xnow)을 따름
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const reopen = async (p, h, ms) => { await p.goto('about:blank'); await open(p, h, ms); };
const login = (p, pid) => p.evaluate((id) => import('/js/core.js').then(({ S }) => localStorage.setItem('naejeon:login:' + S.key, JSON.stringify({ pid: id, exp: Date.now() + 864e5 }))), pid);
const quiet = (p, pid) => p.evaluate((pid) => { localStorage.setItem('naejeon:gift:g1', '1'); localStorage.setItem('naejeon:mkguide', '99'); localStorage.setItem('naejeon:attpop:' + pid, String(Date.now())); localStorage.setItem('naejeon:mkpinhelp', '1'); }, pid);
const box = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e || !e.offsetWidth) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }, sel);
const hit = (a, b) => a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const now = Date.now(), openAt = now - 3600e3;
  be.db.meta.settings = { ...(be.db.meta.settings || {}), market: { open: true, openAt, popAt: openAt } };
  const ids = Object.keys(be.db.players).filter((id) => !be.db.players[id].deleted);
  const [P, Q, R, X] = ids;
  const A = await client(b, be, 'WORK', 'A'), B = await client(b, be, 'WORK', 'B');
  A.on('dialog', (d) => d.accept()); B.on('dialog', (d) => d.accept());
  await A.setViewportSize({ width: 1440, height: 900 }); await B.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'home', 600); await open(B, 'home', 600);
  ok(await B.evaluate(() => document.getElementById('nt-top')?.hidden === true), '로그인 전: 종 버튼 숨김');
  await login(A, P); await quiet(A, P); await login(B, Q); await quiet(B, Q);
  await reopen(A, 'home', 1200); await reopen(B, 'rank', 1200);
  ok(await B.evaluate(() => { const b = document.getElementById('nt-top'); return !!b && !b.hidden && b.querySelector('.nt-n').hidden; }), '로그인: 종 버튼 보임 · 안 읽은 알림 없으면 숫자 없음');

  // ---------- 1. 문파 이동(관리자) → 알림 ----------
  await A.evaluate((q) => import('/js/guild.js').then((g) => g.adminSet(q, 'm')), Q);
  for (let i = 0; i < 20 && !be.db.mknt?.[Q]; i++) await A.waitForTimeout(150);
  ok(be.db.mknt?.[Q]?.n?.[0]?.k === 'guild' && /관리자가 문파를 .+\(으\)로 옮겼어요/.test(be.db.mknt[Q].n[0].t) && be.db.mknt[Q].n[0].h === '#/guild', `관리자 문파 이동 → 알림 → ${JSON.stringify(be.db.mknt?.[Q]?.n?.[0])}`);
  const n0 = be.db.mknt?.[P]?.n?.length || 0;
  await A.evaluate((p) => import('/js/guild.js').then((g) => g.adminSet(p, 'j')), P);
  ok((be.db.mknt?.[P]?.n?.length || 0) === n0, '자기 자신에게는 알림 안 붙임');
  for (let i = 0; i < 20 && (await B.evaluate(() => document.querySelector('#nt-top .nt-n')?.hidden !== false)); i++) await B.waitForTimeout(300);
  ok(await B.evaluate(() => document.querySelector('#nt-top .nt-n')?.textContent === '1' && document.getElementById('nt-top').classList.contains('on')), '받는 사람 화면(랭킹): 종 버튼 숫자 1');

  // ---------- 2. 라인 추첨 결과 → 추첨에 들어간 사람에게 알림 ----------
  const d = { steps: [
    { round: 1, lane: 'mid', kind: 'roll', cands: [Q, R], pick: [Q], pre: [] },
    { round: 2, lane: 'jg', kind: 'roll', cands: [R, X], pick: [X], pre: [] },
    { round: 1, lane: 'top', kind: 'direct', cands: [P], pick: [P], pre: [] }],
    result: { top: [P, ''], jg: [X, ''], mid: [Q, ''], adc: ['', ''], sup: [R, ''] } };
  await A.evaluate((d) => import('/js/board.js').then((m) => m.laneNotes(d)), d);
  await A.waitForTimeout(300);
  const t = (id) => be.db.mknt?.[id]?.n?.[0];
  ok(t(Q)?.k === 'lane' && t(Q).t === '라인 추첨 결과 · 미드 당첨' && t(Q).h === '#/today', `당첨: ${t(Q)?.t}`);
  ok(t(R)?.k === 'lane' && t(R).t === '라인 추첨 결과 · 미드 탈락 → 정글 탈락 · 최종 서폿', `두 번 떨어짐 → 최종 라인: ${t(R)?.t}`);
  ok(t(X)?.t === '라인 추첨 결과 · 정글 당첨', `2라운드 당첨: ${t(X)?.t}`);
  ok(!(be.db.mknt?.[P]?.n || []).some((n) => n.k === 'lane'), '직접 배정만 된 사람(추첨 안 함)은 알림 없음');

  // ---------- 3. 종 창: 목록 · 누르면 그 화면 · 읽음 ----------
  for (let i = 0; i < 20 && (await B.evaluate(() => document.querySelector('#nt-top .nt-n')?.textContent)) !== '2'; i++) await B.waitForTimeout(300);
  ok(await B.evaluate(() => document.querySelector('#nt-top .nt-n')?.textContent === '2'), '종 버튼 숫자 2(문파 + 라인 추첨)');
  await B.click('#nt-top'); await B.waitForTimeout(400);
  const li = await B.evaluate(() => [...document.querySelectorAll('#modal .nt-all li')].map((x) => ({ t: x.innerText, nw: x.classList.contains('new'), h: x.querySelector('a')?.getAttribute('href') })));
  ok(li.length === 2 && li[0].nw && li[1].nw && /🎲/.test(li[0].t) && /미드 당첨/.test(li[0].t) && /🏯/.test(li[1].t) && li[0].h === '#/today', `종 창 목록(새것 먼저·새 표시·아이콘·주소) → ${JSON.stringify(li).slice(0, 220)}`);
  ok(await B.evaluate(() => document.querySelector('#nt-top .nt-n')?.hidden === true), '창을 열면 읽음 → 숫자 사라짐');
  const sheet = await box(B, '#modal .sheet'), vw = 1440;
  ok(sheet && sheet.l >= 0 && sheet.r <= vw, 'PC: 종 창이 화면 안');
  await B.click('#modal .nt-all li a'); await B.waitForTimeout(900);
  ok(await B.evaluate(() => location.hash === '#/today' && !document.getElementById('modal').classList.contains('on')), '알림을 누르면 창 닫히고 그 화면으로');

  // ---------- 4. 종 버튼 자리(PC·휴대폰) ----------
  const pc = { nt: await box(B, '#nt-top'), fd: await box(B, '.fd-top') };
  ok(pc.nt && pc.fd && !hit(pc.nt, pc.fd) && pc.fd.l - pc.nt.r >= 4 && pc.fd.l - pc.nt.r <= 14 && Math.abs(pc.nt.t - pc.fd.t) < 1, `PC: 검색 버튼 바로 왼쪽 · 겹침 없음 → ${JSON.stringify(pc)}`);
  for (const w of [1280, 1000]) {
    await B.setViewportSize({ width: w, height: 820 }); await B.waitForTimeout(350);
    const r = { nt: await box(B, '#nt-top'), fd: await box(B, '.fd-top') };
    ok(r.nt && !hit(r.nt, r.fd) && r.nt.l > 0, `PC ${w}px: 겹침 없음`);
  }
  for (const w of [390, 360]) {
    await B.setViewportSize({ width: w, height: 800 }); await B.waitForTimeout(400);
    const r = { nt: await box(B, '#nt-top'), fd: await box(B, '.fd-top'), cf: await box(B, '#chatfab'), pr: await box(B, '#side #presence') };
    const bad = ['fd', 'cf', 'pr'].filter((k) => hit(r.nt, r[k]));
    ok(r.nt && r.nt.l > 0 && r.nt.r <= w && !bad.length, `휴대폰 ${w}px: 종 버튼이 검색·채팅 버튼·접속자 표시와 겹치지 않음 ${bad.join(',')} → ${JSON.stringify(r)}`);
    ok(await B.evaluate((w) => document.documentElement.scrollWidth <= w, w), `휴대폰 ${w}px: 가로 넘침 없음`);
  }
  await B.setViewportSize({ width: 1440, height: 900 });

  // ---------- 5. 지운 선수 흔적 ----------
  be.write('players', R, { ...be.db.players[R], mk: { rv: R } }, true, 'Z');
  be.write('players', P, { ...be.db.players[P], mk: { ...(be.db.players[P].mk || {}), rv: R, ru: now + 864e5 } }, true, 'Z');
  await reopen(A, 'market', 1800); // 구매 주문 문서는 시장 화면에서 구독
  for (let i = 0; i < 20 && !be.db.mkt?.stock?.fair; i++) await A.waitForTimeout(200);
  const fr = be.db.mkt?.stock?.fair || {};
  ok(Object.keys(fr).length >= 10 && Object.values(fr).every((v) => v >= 400 && v <= 1600) && !(R in fr && be.db.players[R].deleted), `주가 갱신 때 종목별 기준값(fair) 기록(연동 서버가 빈 시간에 씀) → ${Object.keys(fr).length}종목`);
  be.write('mkt', 'ord', { o: { oR: { k: 'lb1', p: 500, n: 1, by: R, st: 'open', at: now }, oX: { k: 'lb1', p: 400, n: 1, by: X, st: 'open', at: now } } }, false, 'Z');
  await A.waitForTimeout(500);
  ok(await A.evaluate((r) => import('/js/core.js').then((c) => c.mkRival(c.loginId()) === r), R), '지우기 전: 라이벌 보임');
  ok(await A.evaluate(() => import('/js/market.js').then((m) => m.ordBest('lb1', '')?.id === 'oR')), '지우기 전: 가장 비싼 주문 = R의 주문');
  be.write('players', R, { ...be.db.players[R], deleted: true, upd: { __ts: Date.now() } }, true, 'Z'); // 선수는 upd 이후 바뀐 것만 받음
  await A.waitForTimeout(600);
  ok(await A.evaluate(() => import('/js/core.js').then((c) => c.mkRival(c.loginId()) === '')), '지운 뒤: 라이벌 안 보임');
  ok(await A.evaluate(() => import('/js/market.js').then((m) => m.ordBest('lb1', '')?.id === 'oX')), '지운 뒤: 지운 선수의 구매 주문은 체결 상대에서 빠짐');
  const nR = be.db.mknt?.[R]?.n?.length || 0;
  await A.evaluate((r) => import('/js/mknote.js').then((m) => m.ntPush(r, 'gift', '시험')), R);
  ok((be.db.mknt?.[R]?.n?.length || 0) === nR, '지운 선수에게는 알림 안 붙임');

  // ---------- 6. 시계 기준: 경매 마감 판단은 서버 시각(xnow) ----------
  const st = await A.evaluate(() => Promise.all([import('/js/core.js'), import('/js/market.js')]).then(([c, m]) => {
    const l = { end: Date.now() + 3600e3 }, a = m.lstate(l).k, sv = c.S.store.serverNow;
    c.S.store.serverNow = () => Date.now() + 2 * 3600e3; const b = m.lstate(l).k; c.S.store.serverNow = sv; return [a, b]; }));
  ok(st[0] === 'open' && st[1] === 'back', `기기 시계로는 1시간 남았어도 서버 시각이 지났으면 마감 → ${st}`);

  const errs = [A, B].flatMap((p) => p.errs || []);
  ok(!errs.length, '페이지 오류 없음 ' + errs.join(' | ').slice(0, 200));
  await b.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
