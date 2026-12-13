// 사이트 품질 묶음(2026-12-10)
//  · 내 알림(사이트 전체): 크리스마스 선물·라인 추첨 결과 → 받는 사람 알림 문서(mknt) · 오른쪽 위 종 버튼 숫자 · 종 창 목록 · 읽음
//    없앤 시장·문파 알림(옛 기록)은 문서에 남아 있어도 목록·숫자에 안 보임(2026-12-13)
//    종 버튼 자리: PC는 검색 버튼 바로 왼쪽(겹침 없음), 휴대폰은 위쪽 줄(검색·채팅 버튼·접속자 표시와 겹치지 않음) · 로그아웃이면 숨김
//  · 지운 선수에게는 알림을 붙이지 않음
//  · 시계 기준: 마감 판단이 기기 시계가 아니라 서버 시각(xnow)을 따름
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const reopen = async (p, h, ms) => { await p.goto('about:blank'); await open(p, h, ms); };
const login = (p, pid) => p.evaluate((id) => import('/js/core.js').then(({ S }) => localStorage.setItem('naejeon:login:' + S.key, JSON.stringify({ pid: id, exp: Date.now() + 864e5 }))), pid);
const quiet = (p, pid) => p.evaluate(() => { localStorage.setItem('naejeon:gift:g1', '1'); }, pid);
const box = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e || !e.offsetWidth) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }, sel);
const hit = (a, b) => a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const now = Date.now();
  const ids = Object.keys(be.db.players).filter((id) => !be.db.players[id].deleted);
  const [P, Q, R, X] = ids;
  be.seed('mknt', [{ id: Q, pid: Q, deleted: false, n: [{ id: 'old1', k: 'outbid', t: '옛 시장 알림', at: now - 3600e3, h: '#/cwallet' }, { id: 'old2', k: 'guild', t: '옛 문파 알림', at: now - 3500e3, h: '#/guild' }] }]); // 없앤 기능의 옛 알림
  const A = await client(b, be, 'WORK', 'A'), B = await client(b, be, 'WORK', 'B');
  A.on('dialog', (d) => d.accept()); B.on('dialog', (d) => d.accept());
  await A.setViewportSize({ width: 1440, height: 900 }); await B.setViewportSize({ width: 1440, height: 900 });
  await open(A, 'home', 600); await open(B, 'home', 600);
  ok(await B.evaluate(() => document.getElementById('nt-top')?.hidden === true), '로그인 전: 종 버튼 숨김');
  await login(A, P); await quiet(A, P); await login(B, Q); await quiet(B, Q);
  await reopen(A, 'home', 1200); await reopen(B, 'rank', 1200);
  ok(await B.evaluate(() => { const b = document.getElementById('nt-top'); return !!b && !b.hidden && b.querySelector('.nt-n').hidden; }), '로그인: 종 버튼 보임 · 안 읽은 알림 없으면 숫자 없음');

  ok(await B.evaluate(() => document.querySelector('#nt-top .nt-n')?.hidden === true), '옛 시장·문파 알림은 안 읽은 숫자에 안 셈');
  // ---------- 1. 크리스마스 선물 → 알림 ----------
  const gift = (to) => A.evaluate((q) => import('/js/mknote.js').then((m) => m.ntPush(q, 'xgift', '시험님이 크리스마스 가챠권 1장을 선물했어요', '#/xmasbag')), to);
  await gift(Q);
  for (let i = 0; i < 20 && be.db.mknt?.[Q]?.n?.[0]?.k !== 'xgift'; i++) await A.waitForTimeout(150);
  ok(be.db.mknt?.[Q]?.n?.[0]?.k === 'xgift' && be.db.mknt[Q].n[0].h === '#/xmasbag', `선물 → 알림 → ${JSON.stringify(be.db.mknt?.[Q]?.n?.[0])}`);
  const n0 = be.db.mknt?.[P]?.n?.length || 0;
  await gift(P);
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
  ok(await B.evaluate(() => document.querySelector('#nt-top .nt-n')?.textContent === '2'), '종 버튼 숫자 2(선물 + 라인 추첨, 옛 알림 제외)');
  await B.click('#nt-top'); await B.waitForTimeout(400);
  const li = await B.evaluate(() => [...document.querySelectorAll('#modal .nt-all li')].map((x) => ({ t: x.innerText, nw: x.classList.contains('new'), h: x.querySelector('a')?.getAttribute('href') })));
  ok(li.length === 2 && li[0].nw && li[1].nw && /🎲/.test(li[0].t) && /미드 당첨/.test(li[0].t) && /🎄/.test(li[1].t) && li[0].h === '#/today', `종 창 목록(새것 먼저·새 표시·아이콘·주소) → ${JSON.stringify(li).slice(0, 220)}`);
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

  // ---------- 5. 지운 선수 ----------
  be.write('players', R, { ...be.db.players[R], deleted: true, upd: { __ts: Date.now() } }, true, 'Z'); // 선수는 upd 이후 바뀐 것만 받음
  await A.waitForTimeout(600);
  const nR = be.db.mknt?.[R]?.n?.length || 0;
  await A.evaluate((r) => import('/js/mknote.js').then((m) => m.ntPush(r, 'xgift', '시험')), R);
  ok((be.db.mknt?.[R]?.n?.length || 0) === nR, '지운 선수에게는 알림 안 붙임');

  // ---------- 6. 시계 기준: 마감 판단은 서버 시각(xnow) ----------
  const st = await A.evaluate(() => import('/js/core.js').then((c) => {
    const sv = c.S.store.serverNow, a = Math.abs(c.xnow() - Date.now()) < 5000;
    c.S.store.serverNow = () => Date.now() + 2 * 3600e3; const b = c.xnow() - Date.now() > 3600e3; c.S.store.serverNow = sv; return [a, b]; }));
  ok(st[0] && st[1], `기기 시계가 아니라 서버 시각을 따름(서버가 2시간 앞서면 xnow도 앞섬) → ${st}`);

  const errs = [A, B].flatMap((p) => p.errs || []);
  ok(!errs.length, '페이지 오류 없음 ' + errs.join(' | ').slice(0, 200));
  await b.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
