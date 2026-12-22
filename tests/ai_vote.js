// AI 추천 투표(2026-12-18, js/aivote.js): 팀 구성하기 'AI 추천' → 접속자 모두(팀 구성·다른 화면·휴대폰)에게 같은 투표 창 · 기준 카드 4장 ·
// 익명 표 수 · 연 사람만 확정(45초가 지나면 가장 많이 고른 기준) · 확정되면 모두 같은 시각에 창이 닫히고 팀 구성하기로 + 색감 효과 · 기준 연결선.
// (4명의 화면을 그래픽카드 없는 한 서버에서 동시에 그리면 늦어지므로 WebGL 연출은 끄고 투표·시각 맞춤만 본다. WebGL 연출은 today_gl.js)
// 기준을 고르기 전(라인 지원으로 막 들어온 라인업)에는 색감 효과·연결선 없음. 관리 화면의 'AI 팀 나누기 기준'은 없앰. 연 사람의 취소
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend, device } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ args: ['--disable-3d-apis'] }); const seed = await makeSeed(b);
  const sc = { a1: { adc: 40 }, a2: { adc: 20 }, u1: { sup: 40 }, u2: { sup: 22 }, t1: { top: 30 }, t2: { top: 10 }, j1: { jg: 25 }, j2: { jg: 24 }, m1: { mid: 20 }, m2: { mid: 30 } };
  for (const [id, s] of Object.entries(sc)) seed.players.push({ id, name: '선수' + id, scores: { top: 10, jg: 10, mid: 10, adc: 10, sup: 10, ...s }, mainLane: 'top' });
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'), B = await client(b, be, 'WORK', 'B'), C = await client(b, be, 'WORK', 'C');
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }) });
  const ALL = [['A', A], ['B', B], ['C', C], ['M', M]];
  for (const [, P] of ALL) { await P.addInitScript(() => localStorage.setItem('naejeon:lite', '0')); P.on('dialog', (d) => d.accept()); }
  await open(A, 'today', 1200); await open(B, 'today', 1000); await open(C, 'players', 1000); await open(M, 'home', 1000);
  const D = () => be.db.meta.aivote;
  const BL = ['t1', 'j1', 'm1', 'a1', 'u1'], RD = ['t2', 'j2', 'm2', 'a2', 'u2'];
  // 라인 지원처럼 새 라인업이 들어옴(기준 없음) → 색감 효과·연결선 없음, AI 버튼이 빛남
  await A.evaluate(async ([bl, rd]) => { const { refresh } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); setDraftTeams(bl, rd); refresh(); }, [BL, RD]);
  await A.waitForTimeout(1500);
  const pre = (P) => P.evaluate(() => ({ mt: document.getElementById('main').dataset.mt || '', tag: !!document.querySelector('.mt-tag'), sp: !!document.querySelector('.arena>svg.sp-link'), nudge: !!document.querySelector('[data-a=tAi].ai-nudge'), score: document.querySelector('[data-live=bs]')?.textContent }));
  for (const [n, P] of [['A', A], ['B', B]]) { const s = await pre(P); ok(!s.mt && !s.tag && !s.sp && s.nudge && s.score, `${n}: 기준 고르기 전 — 색감 효과·단계 표시·연결선 없음, 점수는 보임, AI 버튼 빛남 ${JSON.stringify(s)}`); }
  // 관리 화면: 기준 고르는 칸 없음
  await open(B, 'admin', 900);
  await B.evaluate(async () => { const { S } = await import('/js/core.js'); S.admin = true; document.querySelector('[data-a=admTab][data-t=play]')?.click(); }); await B.waitForTimeout(600);
  ok(!(await B.$('[name=aiSplit]')) && /AI 추천 창에서/.test(await B.evaluate(() => document.getElementById('cfgf')?.innerText || '')), '관리 > 내전 규칙: AI 팀 나누기 기준 칸 없음 · 안내 문구');
  await open(B, 'today', 1000);

  // ---- 1. 연 사람이 확정 ----
  await A.click('[data-a=tAi]'); await A.waitForTimeout(1500);
  ok(D()?.status === 'open' && Object.keys(D().opts).join() === 'tj,tm,tb,min', '투표 창 열림(meta/aivote) · 기준 4가지 계산');
  for (const [n, P] of ALL) {
    const s = await P.evaluate(async () => { const { S } = await import('/js/core.js'), dd = S.store.data.meta.aivote.base, S0 = { names: [...dd.blue, ...dd.red].map((x) => S.st.P[x].name) }; const m = document.querySelector('#modal.on .av'); return m && { cards: m.querySelectorAll('.av-c').length, leak: /BLUE|RED|블루|레드|\d\.\d/.test(m.innerText) || [...S0.names].some((x) => m.innerText.includes(x)), ico: m.querySelectorAll('.av-g i').length, go: !!m.querySelector('[data-a=avGo]'), cancel: !!m.querySelector('[data-a=avCancel]'), sec: +m.querySelector('[data-av=sec]')?.textContent, w: m.closest('.sheet').getBoundingClientRect().width }; });
    ok(s && s.cards === 4 && !s.leak && s.ico === 20 && s.sec > 35 && s.sec <= 45, `${n}: 같은 투표 창(기준 카드 4장 · 팀 명단·점수·단계 안 보임 · 남은 ${s?.sec}초 · 너비 ${Math.round(s?.w)}px)`);
    ok(n === 'A' ? s.go && s.cancel : !s.go && !s.cancel, `${n}: 확정·취소 버튼은 연 사람만 (${s.go}/${s.cancel})`);
  }
  ok((await A.$eval('#modal.on .sheet', (e) => e.getBoundingClientRect().width)) >= 1000, 'PC 창은 넓게(1000px 이상)');
  ok((await M.$eval('#modal.on .sheet', (e) => { const r = e.getBoundingClientRect(); return r.width >= 355 && r.height >= 600; })), '휴대폰은 화면 가득');
  await B.keyboard.press('Escape'); await B.mouse.click(4, 4); await B.waitForTimeout(300);
  ok(!!(await B.$('#modal.on .av')), 'Esc·바깥 누르기로 안 닫힘');
  // 투표(익명): B·C → ③ 탑·바텀, M → ① 탑·정글
  await B.click('#modal.on .av-c[data-k=tb]'); await C.click('#modal.on .av-c[data-k=tb]'); await M.tap('#modal.on .av-c[data-k=tj]'); await A.waitForTimeout(1200);
  const cnt = (P) => P.evaluate(() => Object.fromEntries([...document.querySelectorAll('#modal.on .av-c')].map((c) => [c.dataset.k, +c.querySelector('[data-av=n]').textContent])));
  const ca = await cnt(A), cm = await cnt(M);
  ok(ca.tb === 2 && ca.tj === 1 && ca.tm === 0 && JSON.stringify(ca) === JSON.stringify(cm), '표 수가 모두에게 같이 보임: ' + JSON.stringify(ca));
  const txt = await A.$eval('#modal.on .av', (e) => e.innerText);
  ok(!/[BCM]님/.test(txt) && /투표\s*3\s*명/.test(txt), '누가 골랐는지는 안 보이고 인원만(익명)');
  ok(await B.$eval('#modal.on .av-c[data-k=tb]', (e) => e.classList.contains('mine')) && !(await A.$('#modal.on .av-c.mine')), '내 선택은 나에게만 표시');
  // 표를 바꾸면 옮겨감
  await C.click('#modal.on .av-c[data-k=tm]'); await A.waitForTimeout(900);
  const c2 = await cnt(A); ok(c2.tb === 1 && c2.tm === 1, '표 바꾸기: ' + JSON.stringify(c2));
  // 연 사람이 ① 골라 확정 → 모두 같은 시각에 닫히고 팀 구성하기 + 색감 효과
  for (const [, P] of ALL) await P.evaluate(() => { window.__cl = 0; const m = document.getElementById('modal'); new MutationObserver(() => { if (!m.classList.contains('on') && !window.__cl) window.__cl = Date.now(); }).observe(m, { attributes: true, attributeFilter: ['class'] }); window.__mt = 0; const mn = document.getElementById('main'); new MutationObserver(() => { if (mn.dataset.mt && !window.__mt) window.__mt = Date.now(); }).observe(mn, { attributes: true, attributeFilter: ['data-mt'] }); });
  await A.click('#modal.on .av-c[data-k=tj]'); await A.waitForTimeout(300);
  ok(/① 탑·정글 vs 미드·바텀/.test(await A.$eval('[data-a=avGo]', (e) => e.innerText)), '확정 버튼에 고른 기준 표시');
  await A.click('#modal.on [data-a=avGo]'); await A.waitForTimeout(600);
  ok(D().status === 'done' && D().pick === 'tj' && !D().auto, '연 사람이 ①로 확정');
  const st = await B.evaluate(() => ({ win: document.querySelector('#modal.on .av-c.win')?.dataset.k, lose: document.querySelectorAll('#modal.on .av-c.lose').length, sub: document.querySelector('#modal.on [data-av=sub]')?.innerText }));
  ok(st.win === 'tj' && st.lose === 3 && /확정/.test(st.sub), 'B 화면에도 확정된 카드 강조: ' + JSON.stringify(st));
  await A.waitForTimeout(3500);
  const opt = D().opts.tj, lim = { close: 1.5, chal: 3.5 };
  const r = [];
  for (const [n, P] of ALL) {
    const s = await P.evaluate(async () => { const { S } = await import('/js/core.js'); return { modal: !!document.querySelector('#modal.on'), hash: location.hash, mt: document.getElementById('main').dataset.mt || '', sp: document.querySelectorAll('.arena>svg.sp-link .sp-g').length, cl: window.__cl, mtAt: window.__mt, ai: S.store.data.meta.todayDraft?.ai, blue: [...document.querySelectorAll('.lrow .slot.blue[data-di]')].map((e) => e.dataset.di).length }; });
    r.push(s);
    ok(!s.modal && /#\/today/.test(s.hash) && s.mt && s.sp >= 1 && s.ai === 'tj', `${n}: 창 닫힘 → 팀 구성하기 · 색감 효과(${s.mt}) · 연결선 ${s.sp}개`);
  }
  const want = (() => { const g = opt.diff; return g < 0.05 ? 'even' : g <= 1.5 ? 'close' : g >= 3.5 ? 'chal' : 'lead'; })();
  ok(r.every((s) => s.mt === r[0].mt), '모두 같은 단계: ' + r.map((s) => s.mt).join(','));
  const cls = r.map((s) => s.cl), mts = r.map((s) => s.mtAt).filter(Boolean);
  ok(Math.max(...cls) - Math.min(...cls) < 400, `창 닫힘 시각 차이 ${Math.max(...cls) - Math.min(...cls)}ms (0.4초 안)`);
  ok(mts.length === 4 && Math.max(...mts) - Math.min(...mts) < 700, `색 바뀐 시각 차이 ${Math.max(...mts) - Math.min(...mts)}ms`);
  const dr = be.db.meta.todayDraft;
  ok(['t', 'j', 'm', 'a', 'u'].every((_, i) => dr.blue[i] === opt.blue[i] && dr.red[i] === opt.red[i]) && dr.ai === 'tj' && dr.aiRid === D().rid, '공용 라인업에 ① 기준 팀·기준 저장');
  { const def = await A.evaluate(async () => { const { mtLimits } = await import('/js/stats.js'); const { settings } = await import('/js/core.js'); return mtLimits(settings()); });
    const w2 = (() => { const g = opt.diff; return g < 0.05 ? 'even' : g <= def.close ? 'close' : g >= def.chal ? 'chal' : 'lead'; })();
    ok(r[0].mt === w2, `단계가 점수 차(${opt.diff})에 맞음: ${r[0].mt} (기준 접전 ${def.close} · 도전 ${def.chal})`); }
  ok(/AI · 탑·정글/.test(await A.$eval('[data-a=tAi]', (e) => e.textContent)) && !(await A.$('[data-a=tAi].ai-nudge')), 'AI 버튼에 지금 기준 표시 · 빛남 꺼짐');

  // ---- 2. 45초가 지나면 가장 많이 고른 기준으로 자동 확정 ----
  await B.click('[data-a=tAi]'); await B.waitForTimeout(1500);
  ok(D().status === 'open' && !!(await A.$('#modal.on .av')) && !!(await B.$('#modal.on [data-a=avGo]')) && !(await A.$('#modal.on [data-a=avGo]')), '이번엔 B가 열면 B만 확정 버튼');
  await A.click('#modal.on .av-c[data-k=tm]'); await C.click('#modal.on .av-c[data-k=tm]'); await M.tap('#modal.on .av-c[data-k=tb]'); await B.click('#modal.on .av-c[data-k=tb]');
  await A.waitForTimeout(800);
  ok((await cnt(C)).tm === 2 && (await cnt(C)).tb === 2, '2:2 동점(연 사람 B는 ③)');
  for (const [, P] of ALL) await P.evaluate(() => { window.__cl = 0; });
  const left = D().endAt - (await A.evaluate(async () => { const { S } = await import('/js/core.js'); return S.store.serverNow(); }));
  await A.waitForTimeout(Math.max(0, left) + 6000);
  ok(D().status === 'done' && D().auto && D().pick === 'tb', `45초 뒤 자동 확정 · 동점이면 연 사람이 고른 ③ (${D().pick}, auto ${D().auto})`);
  for (const [n, P] of ALL) { const s = await P.evaluate(async () => { const { S } = await import('/js/core.js'); return { modal: !!document.querySelector('#modal.on'), hash: location.hash, ai: S.store.data.meta.todayDraft?.ai, mt: document.getElementById('main').dataset.mt || '' }; }); ok(!s.modal && /#\/today/.test(s.hash) && s.ai === 'tb' && s.mt, `${n}: 자동 확정 뒤 팀 구성하기 · 효과 (${s.mt})`); }
  // 자동 확정 규칙(표 → 연 사람 → 점수 차 → 아무도 안 고르면 점수 최소차)
  const win = await A.evaluate(async () => { const { aiWinner } = await import('/js/aivote.js'); const o = (d, ok = true) => ({ ok, diff: d }); const base = { rid: 'r', ok: 'own', opts: { tj: o(3), tm: o(1), tb: o(2), min: o(0.5) } };
    return [aiWinner({ ...base, votes: {} }), aiWinner({ ...base, votes: { x: 'tj@r', y: 'tb@r', own: 'tb@r' } }), aiWinner({ ...base, votes: { x: 'tj@r', y: 'tb@r' } }), aiWinner({ ...base, votes: { x: 'tj@r', y: 'tb@r', own: 'min@r' } }), aiWinner({ ...base, votes: { x: 'tj@old', y: 'tb@r' } }), aiWinner({ ...base, opts: { ...base.opts, tb: o(2, false) }, votes: { y: 'tb@r', x: 'tj@r' } })]; });
  ok(JSON.stringify(win) === JSON.stringify(['min', 'tb', 'tb', 'min', 'tb', 'tj']), '자동 확정 규칙: 표 없음→최소차 · 최다 · 동점은 연 사람 것→점수 차 작은 쪽 · 다른 판 표·못 나누는 기준 표는 안 셈: ' + JSON.stringify(win));

  // ---- 3. 연 사람의 취소: 모두 닫히고 팀 그대로 ----
  const before = JSON.stringify([be.db.meta.todayDraft.blue, be.db.meta.todayDraft.red, be.db.meta.todayDraft.ai]);
  await open(C, 'players', 800);
  await A.click('[data-a=tAi]'); await A.waitForTimeout(1500);
  ok(!!(await C.$('#modal.on .av')), '다른 화면(선수)에 있던 C에게도 창');
  // 투표 중에 새로 들어온 사람(F)도 같은 창(처음 접속 때 통계 계산 전이라도 오류 없이)
  await B.click('#modal.on .av-c[data-k=tm]'); await B.waitForTimeout(500);
  const F = await client(b, be, 'WORK', 'F'); await open(F, 'players', 1500);
  const fv = await F.evaluate(() => ({ av: !!document.querySelector('#modal.on .av'), n: document.querySelector('#modal.on .av-c[data-k=tm] [data-av=n]')?.textContent, go: !!document.querySelector('#modal.on [data-a=avGo]') }));
  ok(fv.av && fv.n === '1' && !fv.go, '투표 중에 들어온 사람도 같은 창 · 지금 표 수 · 확정 버튼 없음 ' + JSON.stringify(fv));
  ALL.push(['F', F]);
  await A.click('#modal.on [data-a=avCancel]'); await A.waitForTimeout(1500);
  const cn = await Promise.all(ALL.map(([, P]) => P.$('#modal.on .av')));
  ok(D().status === 'closed' && cn.every((x) => !x) && JSON.stringify([be.db.meta.todayDraft.blue, be.db.meta.todayDraft.red, be.db.meta.todayDraft.ai]) === before, '취소: 모두의 창 닫힘 · 팀·기준 그대로');
  ok(/#\/players/.test(await C.evaluate(() => location.hash)), '취소면 다른 화면 사람은 그대로');

  // ---- 4. 손으로 옮기면 새 단계로 따라감 · 라인 지원으로 새 라인업이 오면 효과 꺼짐 ----
  const mt0 = await A.evaluate(() => document.getElementById('main').dataset.mt);
  await A.evaluate(async () => { const { refresh } = await import('/js/core.js'); const t = await import('/js/today.js'); const d = t.draftNow(); [d.blue[3], d.red[3]] = [d.red[3], d.blue[3]]; [d.blue[4], d.red[4]] = [d.red[4], d.blue[4]]; d.updatedAt = Date.now(); refresh(); });
  await A.waitForTimeout(1200);
  const mt1 = await A.evaluate(() => ({ mt: document.getElementById('main').dataset.mt, tag: document.querySelector('.mt-tag em')?.textContent }));
  ok(!!mt1.mt && !!mt1.tag, `기준을 고른 뒤 손으로 옮기면 효과는 새 단계로 계속 (${mt0} → ${mt1.mt})`);
  await A.evaluate(async ([bl, rd]) => { const { refresh } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); setDraftTeams(bl, rd); refresh(); }, [BL, RD]);
  await A.waitForTimeout(1500);
  const off = await pre(A); ok(!off.mt && !off.tag && !off.sp && off.nudge, '라인 지원으로 새 라인업 → 효과·연결선 꺼짐, AI 버튼 다시 빛남');
  const errs = ALL.flatMap(([n, P]) => P.errs.map((e) => n + ': ' + e)); console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
