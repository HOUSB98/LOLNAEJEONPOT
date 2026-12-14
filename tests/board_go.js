// 라인 지원 최종 결과 창(2026-12-14): 닫기 버튼 없음(Esc로도 안 닫힘) · AI 추천은 누구나 · 누군가 '라인업 확인'을 누르면
// 모든 접속자의 창이 같이 닫히고 팀 구성하기로 이동 → 균형·접전·도전 연출은 창이 닫힌 뒤에 진행
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'), B = await client(b, be, 'WORK', 'B'), C = await client(b, be, 'WORK', 'C');
  for (const P of [A, B]) await P.addInitScript(() => localStorage.setItem('naejeon:lite', '0'));
  await open(A, 'today', 1000); await open(B, 'today', 1000); await open(C, 'players', 1000);
  await A.click('[data-a=tBoard]'); await A.waitForTimeout(500); await A.click('#modal.on [data-a=bdOpen]'); await A.waitForTimeout(1200);
  const D = () => be.db.meta.board;
  const last = D().ids[D().ids.length - 1];
  await A.evaluate(async (last) => { const { S } = await import('/js/core.js'); await S.store.tx('meta', 'board', (r) => { const picks = { ...r.picks }, done = {}; r.ids.forEach((id) => { if (id !== last) { picks[id] = ['any']; done[id] = true; } }); return { ...r, picks, done }; }); }, last);
  await A.waitForTimeout(600);
  await A.click(`#modal.on [data-a=bdMe][data-id="${last}"]`); await A.waitForTimeout(300);
  await A.click('#modal.on [data-a=bdPick][data-o="any"]'); await A.waitForTimeout(500);
  await A.click('#modal.on [data-a=bdDone]'); await A.waitForTimeout(1500);
  ok(D().status === 'play', '모두 완료 → 추첨');
  for (const P of [A, B, C]) await P.click('#modal.on [data-a=bdSkip]').catch(() => {});
  await A.waitForTimeout(800);
  const fin = (P) => P.evaluate(() => { const m = document.querySelector('#modal.on .lp'); return m && { ai: !!m.querySelector('[data-a=bdAi]:not([disabled])'), lineup: !!m.querySelector('[data-a=bdLineup]'), close: !!m.querySelector('[data-a=bdClose], .x, [data-a=closeModal]') }; });
  const fb = await fin(B), fc = await fin(C);
  ok(fb && fb.ai && fb.lineup && !fb.close, `연 사람이 아닌 B도 AI 추천 · 닫기 버튼 없음 (${JSON.stringify(fb)})`);
  ok(fc && fc.ai && !fc.close, '다른 화면(선수)에 있던 C도 결과 창');
  await B.keyboard.press('Escape'); await B.waitForTimeout(300);
  ok(!!(await B.$('#modal.on .lp')), 'Esc로 안 닫힘');
  await B.mouse.click(5, 5); await B.waitForTimeout(300);
  ok(!!(await B.$('#modal.on .lp')), '바깥을 눌러도 안 닫힘');
  // B가 AI 추천 → 모든 화면에 반영
  await B.click('#modal.on [data-a=bdAi]'); await B.waitForTimeout(1200);
  ok(!!D().ai && !!(await C.$('#modal.on .lf-ai')), `B의 AI 추천이 판에 적히고 C 화면에도 (${D().status})`);
  // C가 라인업 확인 → A·B·C 모두 창 닫힘 + 팀 구성하기
  await C.click('#modal.on [data-a=bdLineup]');
  await C.waitForTimeout(1600);
  ok(D().status === 'done' && !!D().goAt, '판에 goAt 기록 · 추첨 끝(done)');
  for (const [n, P] of [['A', A], ['B', B], ['C', C]]) {
    const s = await P.evaluate(() => ({ modal: !!document.querySelector('#modal.on'), hash: location.hash }));
    ok(!s.modal && /#\/today/.test(s.hash), `${n}: 창 닫힘 · 팀 구성하기 (${JSON.stringify(s)})`);
  }
  // 라인업 반영 + 단계 표시와 화면 색이 맞음(창이 닫힌 뒤 진행)
  await A.waitForTimeout(1200);
  const lu = await A.evaluate(async () => { const { S } = await import('/js/core.js'); const t = document.querySelector('.mt-tag em')?.textContent || ''; return { filled: document.querySelectorAll('.arena [data-a=tSlot] .nm, .arena .slot.on, .arena .pl').length, tag: t, mt: document.getElementById('main').dataset.mt || '' }; });
  const want = { '均衡': 'even', '接戰': 'close', '挑戰': 'chal' }[lu.tag] || '';
  ok(lu.mt === want, `단계 표시(${lu.tag || '없음'})와 화면 색(${lu.mt || '없음'})이 맞음`);
  const draft = await A.evaluate(async () => { const { S } = await import('/js/core.js'); return S.store.data.meta?.todayDraft; });
  const res = D().result; const L = ['top', 'jg', 'mid', 'adc', 'sup'];
  ok(draft && L.every((l, i) => draft.blue?.[i] === res[l][0] && draft.red?.[i] === res[l][1]), '라인업에 AI 추천 결과가 반영');
  // 다시 그려져도 한 번만(같은 신호로 또 이동하지 않음)
  await B.evaluate(() => { location.hash = '#/players'; }); await B.waitForTimeout(1500);
  ok(/#\/players/.test(await B.evaluate(() => location.hash)), '이미 처리한 신호로 다시 끌고 가지 않음');
  const errs = [...A.errs, ...B.errs, ...C.errs]; console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
