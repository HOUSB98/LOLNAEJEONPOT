// 팀 구성하기 여러 기기·함께 보는 창(2026-12-18): 라인 주사위 중계(세 기기 같은 결과·라인업) · 챔피언 창을 연 사람에게도 AI 추천 투표 창 · 확정 시 세 기기 동시에 닫힘(홈에 있던 사람도 팀 구성으로) ·
// 진영 교체 동기화·분석 칸 · 라인 지원 열기·숨기기·다시 열기·취소 시 모두 닫힘 · 창 겹침 막기(라인 지원 중 주사위·AI 추천, 주사위 중 라인 지원)·막힌 버튼 흐림 · 결과 저장
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const A = await client(b, be, 'WORK', 'A'), B = await client(b, be, 'WORK', 'B'), C = await client(b, be, 'WORK', 'C');
  for (const P of [A, B, C]) await P.setViewportSize({ width: 1300, height: 900 });
  await open(A, 'today', 1500); await open(B, 'today', 1500); await open(C, 'home', 1500);
  const ids = await A.evaluate(async () => Object.keys((await import('/js/core.js')).S.st.P));
  const mod = (P) => P.evaluate(() => { const m = document.querySelector('#modal.on .sheet'); return m ? m.className.replace('sheet', '').trim() : ''; });
  const draft = (P) => P.evaluate(async () => { const d = (await import('/js/core.js')).S.store.data.meta.todayDraft || {}; return [...(d.blue || []), '|', ...(d.red || [])].join(','); });
  const watchClose = (P) => P.evaluate(() => { window.__cl = 0; new MutationObserver(() => { if (!document.getElementById('modal').classList.contains('on') && !window.__cl) window.__cl = Date.now(); }).observe(document.getElementById('modal'), { attributes: true }); });

  // 1) 라인 주사위: A가 굴리면 B(팀 구성)·C(홈)에 같은 주사위 · 같은 결과 · 라인업 반영
  await A.click('[data-a=tDice]'); await A.waitForTimeout(300);
  await A.click('#modal.on [data-a=dcLane][data-i="0"]');
  for (const id of ids.slice(0, 3)) await A.click(`#modal.on [data-a=dcPick][data-id="${id}"]`);
  await A.click('#modal.on [data-a=dcRoll]'); await A.waitForTimeout(1200);
  const m1 = [await mod(A), await mod(B), await mod(C)];
  ok(m1.every((x) => /dice-modal/.test(x)), '주사위: 세 기기 모두 주사위 창 ' + JSON.stringify(m1));
  await A.waitForTimeout(6500);
  const res = await Promise.all([A, B, C].map((P) => P.evaluate(() => document.querySelector('#modal.on .dwin')?.innerText.replace(/\s+/g, ' ') || '')));
  ok(res[0] && res.every((r) => r === res[0]), '주사위: 같은 결과 ' + JSON.stringify(res));
  await A.waitForTimeout(1500);
  const dr = [await draft(A), await draft(B), await draft(C)];
  ok(dr.every((x) => x === dr[0]) && ids.slice(0, 3).includes(dr[0].split(',')[0]), '주사위: 라인업 탑 칸 반영(세 기기 같음) ' + dr[0]);
  const foot = await Promise.all([A, B].map((P) => P.evaluate(() => [...document.querySelectorAll('#modal.on #dfoot button')].map((b) => b.dataset.a + ':' + b.innerText.trim()))));
  console.log('    주사위 결과 창 버튼 A', JSON.stringify(foot[0]), 'B', JSON.stringify(foot[1]));
  for (const P of [A, B, C]) await P.evaluate(async () => (await import('/js/core.js')).closeModal());
  await C.waitForTimeout(300);

  // 2) 10명 채우기
  await A.evaluate(async (ids) => { const { refresh } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); setDraftTeams(ids.slice(0, 5), ids.slice(5, 10)); refresh(); }, ids); await A.waitForTimeout(1500);
  ok((await draft(B)) === (await draft(A)), 'A가 채운 10명이 B에도 같음');

  // 3) B가 챔피언 창을 연 상태에서 A가 AI 추천 → B·C에 투표 창 · 확정 시 세 기기 동시에 닫힘 · C는 팀 구성으로
  await B.click('[data-a=tChamp][data-s=blue][data-i="0"]'); await B.waitForTimeout(300);
  const bm0 = await mod(B);
  await A.click('[data-a=tAi]'); await A.waitForTimeout(1500);
  const m3 = [await mod(A), await mod(B), await mod(C)];
  ok(m3.every((x) => /av-sheet/.test(x)), `AI 추천: 세 기기 투표 창(B는 열어 둔 ${bm0} 대신) ` + JSON.stringify(m3));
  await B.click('#modal.on .av-c >> nth=1'); await C.click('#modal.on .av-c >> nth=1'); await A.waitForTimeout(800);
  const cnt = await A.evaluate(() => [...document.querySelectorAll('#modal.on .av-c')].map((c) => c.querySelector('.av-n,.av-cnt,[data-av=n]')?.innerText || c.innerText.match(/(\d+)\s*명/)?.[1] || '').join('/'));
  console.log('    A 화면 표 수', cnt);
  for (const P of [A, B, C]) await watchClose(P);
  await A.click('#modal.on .av-c >> nth=1'); await A.waitForTimeout(300); await A.click('#modal.on [data-a=avGo]'); await A.waitForTimeout(3500);
  const cl = await Promise.all([A, B, C].map((P) => P.evaluate(() => window.__cl)));
  ok(cl.every((x) => x) && Math.max(...cl) - Math.min(...cl) < 600, `AI 추천 확정: 세 기기 창 닫힘 · 차이 ${Math.max(...cl) - Math.min(...cl)}ms`);
  ok(/today/.test(await C.evaluate(() => location.hash)), 'AI 추천 확정: 홈에 있던 C도 팀 구성하기로');
  const d3 = [await draft(A), await draft(B), await draft(C)]; ok(d3.every((x) => x === d3[0]), 'AI 추천 확정: 세 기기 같은 라인업');
  const ai = await Promise.all([A, B, C].map((P) => P.evaluate(() => document.querySelector('.ai-btn')?.innerText.trim())));
  ok(ai.every((x) => x === ai[0] && /AI/.test(x)), 'AI 기준 버튼 표시 같음 ' + JSON.stringify(ai));

  // 4) 진영 교체(B) → A·C 같은 라인업 · 분석 칸 반영
  const o0 = await A.evaluate(() => document.querySelector('.orc-t.blue ul')?.innerText);
  await B.click('[data-a=tSwap]'); await A.waitForTimeout(1500);
  const d4 = [await draft(A), await draft(B), await draft(C)];
  ok(d4.every((x) => x === d4[0]) && d4[0] !== d3[0], '진영 교체: 세 기기 같은 라인업');
  ok((await A.evaluate(() => document.querySelector('.orc-t.red ul')?.innerText)) === o0, '진영 교체: A 분석 칸 플랜도 바뀜');

  // 5) 라인 지원: A가 열면 B·C에 창 · B가 숨기기 → 다시 열기 · A가 취소하면 모두 닫힘
  await A.click('[data-a=tBoard]'); await A.waitForTimeout(400);
  ok(/lp-setup/.test(await mod(A)) && !(await mod(B)), '라인 지원 참가자 고르기: 연 사람(A)만 · B는 창 없음');
  await A.evaluate(async (ids) => { for (const id of ids) { const e = document.querySelector(`#modal.on [data-a=bdSel][data-id="${id}"]`); if (e && !e.classList.contains('on')) e.click(); await new Promise((r) => setTimeout(r, 30)); } }, ids.slice(0, 10));
  await A.click('#modal.on [data-a=bdOpen]'); await A.waitForTimeout(1500);
  const m5 = [await mod(A), await mod(B), await mod(C)];
  ok(m5.every((x) => /lp-sheet/.test(x)), '라인 지원 열림: 세 기기 창 ' + JSON.stringify(m5));
  const hideBtn = await B.$('#modal.on [data-a=bdHide]');
  if (hideBtn) { await hideBtn.click(); await B.waitForTimeout(300); ok(!(await mod(B)), 'B 숨기기 → 창 닫힘'); await B.click('[data-a=tBoard]'); await B.waitForTimeout(500); ok(/lp-sheet/.test(await mod(B)), "B '지원 중' 버튼으로 다시 열기"); }
  else console.log('    (숨기기 버튼 없음)');
  for (const P of [A, B, C]) await watchClose(P);
  A.once('dialog', (d) => d.accept());
  const shut = await A.$('#modal.on [data-a=bdShut]');
  if (shut) { await shut.click(); await A.waitForTimeout(2000);
    const c5 = await Promise.all([A, B, C].map((P) => P.evaluate(() => window.__cl)));
    ok(c5.every((x) => x), '라인 지원 취소: 세 기기 창 닫힘 ' + JSON.stringify(c5.map((x) => x && x - c5[0]))); }
  else ok(false, '취소 버튼 찾지 못함');

  // 6) 창 겹침: 라인 지원 중 B가 숨기고 주사위 → A의 라인 지원 창은?
  await A.click('[data-a=tBoard]'); await A.waitForTimeout(400);
  await A.click('#modal.on [data-a=bdOpen]'); await A.waitForTimeout(1500);
  const h2 = await B.$('#modal.on [data-a=bdHide]'); if (h2) { await h2.click(); await B.waitForTimeout(300); }
  const toastOf = (P) => P.evaluate(() => [...document.querySelectorAll('.toast,#toast,[class*=toast]')].map((e) => e.innerText).join(' ').trim());
  const busy = (P) => P.evaluate(() => ['tAi', 'tBoard', 'tDice'].filter((a) => document.querySelector(`#main .td-acts [data-a=${a}]`)?.classList.contains('td-busy')).join(','));
  await B.waitForTimeout(1100); { const bb = await busy(B), tip = await B.$eval('[data-a=tDice]', (e) => e.title); ok(bb === 'tAi,tDice' && /라인 지원이 진행 중/.test(tip), `라인 지원 중: 주사위·AI 추천 버튼 흐림·이유 (${bb} · ${tip}) · 지원 중 버튼은 그대로`); }
  await B.click('[data-a=tDice]', { force: true }); await B.waitForTimeout(400);
  ok(!(await mod(B)) && /라인 지원이 진행 중/.test(await toastOf(B)) && /lp-sheet/.test(await mod(A)), '라인 지원 중 주사위: 막힘(안내) · A의 지원 창 그대로 ' + await toastOf(B));
  await A.evaluate(async (ids) => { const { refresh } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); setDraftTeams(ids.slice(0, 5), ids.slice(5, 10)); refresh(); }, ids); await B.waitForTimeout(1200);
  await B.click('[data-a=tAi]', { force: true }); await B.waitForTimeout(500);
  ok(!/av-sheet/.test(await mod(A)) && /lp-sheet/.test(await mod(A)), 'AI 추천도 막힘 · A의 지원 창 그대로 ' + await toastOf(B));
  await A.evaluate(async () => { const { S } = await import('/js/core.js'); const d = S.store.data.meta.board; await S.store.put('meta', 'board', { ...d, status: 'closed' }); }); await A.waitForTimeout(1200);
  ok((await busy(B)) === '', '라인 지원 끝나면 흐림 풀림: ' + (await busy(B)));
  for (const P of [A, B, C]) await P.evaluate(async () => (await import('/js/core.js')).closeModal());
  // 주사위 굴러가는 중에 AI 추천·라인 지원 시작 → 막힘
  await A.click('[data-a=tDice]'); await A.waitForTimeout(300); await A.click('#modal.on [data-a=dcLane][data-i="2"]'); for (const id of ids.slice(0, 2)) await A.click(`#modal.on [data-a=dcPick][data-id="${id}"]`); await A.click('#modal.on [data-a=dcRoll]'); await A.waitForTimeout(600);
  await B.evaluate(async () => (await import('/js/core.js')).closeModal()); await B.waitForTimeout(100);
  await B.evaluate(() => document.querySelector('[data-a=tBoard]').click()); await B.waitForTimeout(300);
  const bt = await toastOf(B), bm = await mod(B);
  ok(/주사위가 굴러가는/.test(bt) && !/lp-setup/.test(bm), '주사위 중 라인 지원: 막힘 ' + bt);
  { const bb = await busy(B); ok(/tBoard/.test(bb) && /tAi/.test(bb), '주사위 중: 라인 지원·AI 추천 버튼 흐림 ' + bb); }
  await A.waitForTimeout(7000);
  await B.waitForTimeout(1200); ok((await busy(B)) === '', '주사위 끝나면 흐림 풀림 ' + (await busy(B)));
  await B.evaluate(() => document.querySelector('[data-a=tBoard]').click()); await B.waitForTimeout(300);
  ok(/lp-setup/.test(await mod(B)), '주사위 끝난 뒤 라인 지원: 열림');
  for (const P of [A, B, C]) await P.evaluate(async () => (await import('/js/core.js')).closeModal());
  // 7) 결과 저장: A가 블루 승리 저장 → B·C 라인업/결과 반영
  for (const P of [A, B, C]) await P.evaluate(async () => (await import('/js/core.js')).closeModal());
  for (const P of [A, B, C]) await P.evaluate(async () => (await import('/js/core.js')).closeModal());
  await A.evaluate(async (ids) => { const { refresh } = await import('/js/core.js'); const { setDraftTeams } = await import('/js/today.js'); setDraftTeams(ids.slice(0, 5), ids.slice(5, 10), 'tm'); refresh(); }, ids); await A.waitForTimeout(1500);
  await B.click('[data-a=tChamp][data-s=red][data-i="1"]'); await B.waitForTimeout(300);
  const nm = Object.keys(be.db.matches).length;
  A.on('dialog', (d) => d.accept());
  await A.click('.sb.blue [data-a=tWinSave]'); await A.waitForTimeout(600);
  const sv = await A.$('#modal.on .tsv [data-a]'); console.log('    저장 확인 창:', await mod(A), sv ? await sv.innerText() : '');
  if (await mod(A)) { const btn = await A.$('#modal.on .btn.pri'); if (btn) await btn.click(); }
  await A.waitForTimeout(2000);
  ok(Object.keys(be.db.matches).length === nm + 1, `결과 저장: 경기 1개 추가 (${nm}→${Object.keys(be.db.matches).length})`);
  console.log('    저장 뒤 A 라인업', await draft(A), ' B 라인업', await draft(B), ' B 창', await mod(B), ' C 창', await mod(C));
  console.log('    저장 뒤 A 화면', await A.evaluate(() => [document.querySelector('.td-h .tag')?.innerText, document.querySelector('.orc')?.className, location.hash].join(' / ')));
  const errs = [...A.errs, ...B.errs, ...C.errs]; ok(!errs.length, '페이지 오류 없음 ' + errs.join(' | '));
  await b.close();
})();
